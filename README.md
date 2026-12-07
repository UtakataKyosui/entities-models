# entities-models

持ち物・服・生活の定期タスク・支出予定を扱う、ESM-only の TypeScript ライブラリ群です。各パッケージに型定義と Zod スキーマを同梱しています。

- ドメイン操作は入力を変更しない純粋関数で、業務エラーを `Result` で返します。
- 時刻と ID は `OpContext`（`Clock` / `IdGenerator`）から注入します。
- API 通信や DB 保存は、アプリ側の関数や `Repository` 実装を通して行います。

4つのパッケージの使い方と貸出デモは [ドキュメントサイトの利用案内](docs-site/README.md) を参照してください。

## パッケージを選ぶ

| パッケージ                    | 用途                                                                                           | 利用ガイド                                      |
| ----------------------------- | ---------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| `@utakatakyosui/btsu`         | 持ち物・消耗品の在庫、貸出、カテゴリ・場所・タグ、履歴                                         | [btsu](packages/btsu/README.md)                 |
| `@utakatakyosui/huku`         | 服の作成・検証・編集、種類やサイズによる絞り込み、手放した記録、ブランド・カテゴリの選択候補   | [huku](packages/huku/README.md)                 |
| `@utakatakyosui/kurashi`      | 定期タスク、繰り返し計算、完了・スキップ・休止、期間内の予定の一覧                             | [kurashi](packages/kurashi/README.md)           |
| `@utakatakyosui/shishutsu`    | 支出予定と資産、見積額の 10 進数計算、購入・取り消し、通貨ごとの合計、資産からの購入時期の目安 | [shishutsu](packages/shishutsu/README.md)       |
| `@utakatakyosui/utils-core`   | 共通の Result・検証・時刻・ID・永続化・リポジトリ                                              | [utils-core](packages/utils-core/README.md)     |
| `@utakatakyosui/utils-effect` | Result と Effect v4 の相互変換、遅延実行する永続化                                             | [utils-effect](packages/utils-effect/README.md) |

各ドメインパッケージと `utils-effect` は `utils-core` を利用します。`huku`・`kurashi`・`shishutsu`・`utils-effect` の利用に `btsu` は不要です。

## インストールと最初の利用

必要なパッケージを選んで追加します。Node.js 22 以上が必要です。`kurashi` は追加で `globalThis.Temporal`、`utils-effect` は peer dependency として `effect@^4.1.7` を必要とします。

```sh
pnpm add @utakatakyosui/btsu
```

```ts
import { createItem, defaultContext } from "@utakatakyosui/btsu/models";

const created = createItem(
  { name: "牛乳", quantity: 2, unit: "本" },
  defaultContext,
);
if (created.ok) {
  console.log(created.value);
} else {
  console.error(created.error.code, created.error.message);
}
```

ドメインパッケージのルートと `/models` からモデル・スキーマ・ファクトリ、`/core` から操作・検索・リポジトリを利用できます。詳しい import 先と使用例は各パッケージの README を参照してください。

## エンティティ定義と既存スキーマの連携

API や DB と項目名・型が異なる場合は、アプリ側の境界で変換してから `parseXxx` で検証します。フィールドの制約、OpenAPI、Drizzle ORM との連携は各ガイドにまとめています。

- [btsu のエンティティ定義と連携](packages/btsu/README.md#エンティティ定義と既存スキーマの連携)
- [huku のエンティティ定義と連携](packages/huku/README.md#エンティティ定義と既存スキーマの連携)
- [shishutsu のエンティティ定義と連携](packages/shishutsu/README.md#エンティティ定義と既存スキーマの連携)
- [utils-core で Valibot などのスキーマを使う](packages/utils-core/README.md#valibot-などのスキーマで検証する)
- 各パッケージの `/valibot` エントリに Valibot 版のスキーマがあります（`valibot` は任意の peer dependency）。

## 移行

- 旧 `entities-models` のモデルは `@utakatakyosui/btsu/models`、`entities-models/core` は `@utakatakyosui/btsu/core` に変更します。
- `entities-models/effect` または `@utakatakyosui/btsu-effect` は `@utakatakyosui/utils-effect` に変更します。
- `btsu` の共通 API は互換性のため再エクスポートを維持しています。新たに共通ヘルパーを使う場合は `@utakatakyosui/utils-core` から直接 import してください。

## 開発ドキュメント

- [開発・検証・リリース手順](CONTRIBUTING.md)
- [設計と API の契約](docs/design.md)
- [未対応の課題](docs/follow-ups.md)
- [初期実装計画（履歴）](docs/plan.md)

## ライセンス

[MIT](LICENSE)
