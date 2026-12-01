# @entities-models/models

持ち物管理アプリ向けのエンティティ型と、zod v4 によるランタイムスキーマです。

- エンティティ: `Item` / `Category` / `Location` / `Tag` / `Loan` / `StockMovement`
- ファクトリ: `createItem` / `updateItem` / `createCategory` / `createLocation` / `createTag`
- パーサ: `parseItem` などは `unknown` を受け取り `Result<T>` を返します
- ブランド型 ID、`Result` / `DomainError`、注入用の `Clock` / `IdGenerator`

ESM のみで、Node.js 22 以上が必要です。

## インストール

```sh
pnpm add @entities-models/models
```

## 例

```ts
import { createItem, defaultContext, parseItem } from "@entities-models/models";

const created = createItem({ name: "単3電池", quantity: 8 }, defaultContext);
if (created.ok) {
  console.log(created.value.id);
} else {
  console.error(created.error.code); // "VALIDATION_FAILED"
}

const parsed = parseItem(JSON.parse('{"name":"no id"}'));
console.log(parsed.ok); // false
```

在庫操作や検索は [`@entities-models/core`](https://www.npmjs.com/package/@entities-models/core) にあります。規約と注意点は[リポジトリの README](https://github.com/UtakataKyosui/entities-models#readme) を参照してください。

## ライセンス

MIT
