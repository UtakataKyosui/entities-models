# @utakatakyosui/huku

服を一着ずつ管理する TypeScript パッケージです。服には専用の `GarmentId` が付きます。種類（`category`）は必須で、ブランド・サイズ・色・素材・メモは任意です。種類やサイズには `トップス`、`M`、`W32/L30` のようなラベルを使えます。

```sh
pnpm add @utakatakyosui/huku
```

```ts
import {
  createGarment,
  defaultContext,
  parseGarment,
  updateGarment,
} from "@utakatakyosui/huku";
import { filterGarments } from "@utakatakyosui/huku/core";

const created = createGarment(
  {
    name: "白いシャツ",
    category: "トップス",
    size: "M",
    color: "白",
    material: "綿",
  },
  defaultContext,
);
if (!created.ok) throw new Error(created.error.message);

const loaded = parseGarment(JSON.parse(JSON.stringify(created.value)));
if (!loaded.ok) throw new Error(loaded.error.message);

const updated = updateGarment(
  loaded.value,
  { notes: "替えボタンあり" },
  defaultContext,
);
if (!updated.ok) throw new Error(updated.error.message);

const tops = filterGarments([updated.value], {
  category: "トップス",
  size: "M",
});
```

`@utakatakyosui/huku/models` からもルートと同じモデル API を利用できます。`/core` には、ラベルの完全一致で絞り込む `filterGarments` と、汎用の `Repository`、`createInMemoryRepository`、`getOrError`、`persist` があります。共通の検証・時刻・ID 生成・永続化ヘルパーには `@utakatakyosui/utils-core` を利用します。`@utakatakyosui/btsu` のインストールは不要です。

Node.js 22 以上に対応し、ESM と型定義を同梱します。

Effect v4 で服の検証や保存を組み合わせる場合は `@utakatakyosui/utils-effect` を使えます。[utils-effect の使い方](https://github.com/UtakataKyosui/entities-models/tree/main/packages/utils-effect#readme)

## ブランド・カテゴリの選択候補

`suggestGarmentLabels` は、渡した服で使われているブランドとカテゴリを、件数つきの選択候補として返します。服の登録や絞り込みの入力欄で、既存の表記から選べます。

```ts
import { suggestGarmentLabels } from "@utakatakyosui/huku/core";

const { brands, categories } = suggestGarmentLabels(garments);
// brands: [{ label: "ユニクロ", count: 3 }, ...]
// categories: [{ label: "トップス", count: 5 }, ...]
```

- 同じラベルは 1 つの候補にまとめます。`count` は、そのラベルで `filterGarments` を適用した結果の件数と一致します。
- ブランド未設定の服は `brands` に含めません。
- 候補は件数の降順、件数が同じなら `label` の昇順（UTF-16 コードユニット順）です。入力の順序やロケールに依存しません。
- 空の配列を渡すと、どちらも空の配列を返します。
- 現役の服だけから候補を作るなど、対象を限る場合は先に `filterGarments` で絞った配列を渡します。
- 候補は選択の補助です。`createGarment` と `filterGarments` では、候補にないラベルも自由に入力できます。

## エンティティ定義と既存スキーマの連携

`Garment` のフィールドと制約は `GarmentSchema` で定義しています。アプリの API や DB とフィールド名・型が異なる場合は、境界で変換してから `parseGarment` に渡してください。[モデル定義と TSDoc](https://github.com/UtakataKyosui/entities-models/blob/main/packages/huku/src/garment.ts)

### OpenAPI (`openapi.yaml` など)

`Garment` をそのまま JSON で返す場合は、`components.schemas` のレスポンス定義を以下に合わせます。レスポンスで任意項目が未設定ならキーを省略します。[OpenAPI 3.1 の Schema Object](https://spec.openapis.org/oas/v3.1.0#schema-object)

| フィールド                           | 必須 | OpenAPI の型と制約                                                                      |
| ------------------------------------ | ---- | --------------------------------------------------------------------------------------- |
| `id`                                 | 必須 | `string`、`minLength: 1`                                                                |
| `name`、`category`                   | 必須 | `string`、前後の空白を除いた状態で `minLength: 1`、`maxLength: 200`                     |
| `brand`、`size`、`color`、`material` | 任意 | `string`、ラベルの長さは `name` と同じ                                                  |
| `notes`                              | 任意 | `string`、`maxLength: 2000`。空文字も可、空白は保持                                     |
| `createdAt`、`updatedAt`             | 必須 | `string`、`format: date-time`、`pattern: '[.][0-9]{3}Z$'`。UTC の `Z` 終端とミリ秒 3 桁 |

作成リクエストは `CreateGarmentInput` に合わせ、`name` と `category` を必須にします。`createGarment` が ID と日時を付与します。更新リクエストは `GarmentPatch` に合わせ、省略されたキーの値を維持します。OpenAPI 3.1 では、値を消せる 5 項目（`brand`、`size`、`color`、`material`、`notes`）を `type: [string, 'null']` で表せます。入力のラベルは Huku が前後の空白を除いてから検証するため、リクエストの長さ制約を設ける際は API 側の正規化も考慮してください。[OpenAPI 3.1 のデータ型](https://spec.openapis.org/oas/v3.1.0#data-types)

### Drizzle ORM

アプリのテーブルとマイグレーションを使い、読み込み時に列名をモデルのキーに合わせます。たとえば `created_at` を `createdAt` にマッピングし、日時列が `Date` を返す設定なら `toISOString()` で変換します。未設定を表す任意列の SQL `NULL` はキーを省略してから `parseGarment` に渡します。検証に成功すると `id` が `GarmentId` として型付けされます。[Drizzle のテーブル定義](https://orm.drizzle.team/docs/sql-schema-declaration)

保存時は日時を列設定に合わせて変換し、任意列を消す場合は nullable な列に明示的に SQL `NULL` を書き込みます。`@utakatakyosui/huku/core` の `Repository<Garment, GarmentId>` を使う場合は、`save` を ID による upsert として実装し、列とモデルの変換をリポジトリに置けます。
