# @entities-models/core

[`@entities-models/models`](https://www.npmjs.com/package/@entities-models/models) の上に載る、持ち物管理アプリ向けの純粋なドメインロジックです。

- 在庫操作: `restock` / `consume` / `adjustQuantity` / `setQuantity` / `moveItem` / `changeStatus` / `disposeItem` / `lendItem` / `returnItem`
- 検索・集計: `filterItems` / `searchItems` / `sortItems` / `groupByStatus` / `lowStock` / `expiringWithin` / `overdueLoans` など
- ツリー: `buildTree` / `getDescendantIds` / `getPath` / `reparent`
- リポジトリ: `Repository` インターフェース、`createInMemoryStore`、`commitChange`、`historyOf`

ESM のみで、Node.js 22 以上が必要です。

## インストール

```sh
pnpm add @entities-models/core @entities-models/models
```

## 例

```ts
import {
  commitChange,
  createInMemoryStore,
  historyOf,
  restock,
} from "@entities-models/core";
import { createItem, defaultContext } from "@entities-models/models";

const store = createInMemoryStore();
const created = createItem({ name: "マグカップ", quantity: 2 }, defaultContext);
if (!created.ok) throw new Error(created.error.message);
await store.items.save(created.value);

const restocked = restock(created.value, { amount: 3 }, defaultContext);
if (restocked.ok) {
  await commitChange(store, restocked.value); // item と movement を保存（トランザクションではない）
}
console.log(await historyOf(store, created.value.id));
```

規約と注意点（`commitChange` が非トランザクションであること、ツリー関数にはブランド型 ID を渡すことなど）は[リポジトリの README](https://github.com/UtakataKyosui/entities-models#readme) を参照してください。

## ライセンス

MIT
