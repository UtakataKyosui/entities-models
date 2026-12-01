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

`@utakatakyosui/huku/models` からもルートと同じモデル API を利用できます。`/core` には、ラベルの完全一致で絞り込む `filterGarments` と、汎用の `Repository`、`createInMemoryRepository`、`getOrError`、`persist` があります。共通の検証・時刻・ID 生成・永続化ヘルパーには `@utakatakyosui/btsu` を利用します。

OpenAPI のレスポンスで `Garment` を返す場合は、必須フィールドの `id`、`name`、`category`、`createdAt`、`updatedAt` と、任意フィールドの制約を `GarmentSchema` に合わせます。既存の API や Drizzle の行を読み込む場合は、キー名を合わせ、日時を `toISOString()` で変換し、未設定の任意項目を省略してから `parseGarment` に渡します。`updateGarment` で任意項目を消すときは、その項目に `null` を渡します。

Node.js 22 以上に対応し、ESM と型定義を同梱します。

Effect v4 で服の検証や保存を組み合わせる場合は `@utakatakyosui/utils-effect` を使えます。[utils-effect の使い方](https://github.com/UtakataKyosui/entities-models/tree/main/packages/utils-effect#readme)
