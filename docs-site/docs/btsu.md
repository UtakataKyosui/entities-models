---
title: 持ち物を管理する
---

`pnpm add @utakatakyosui/btsu` でインストールします。

```ts
import { createItem, defaultContext } from "@utakatakyosui/btsu/models";
import { filterItems } from "@utakatakyosui/btsu/core";

const created = createItem({ name: "単3電池", quantity: 8 }, defaultContext);
if (!created.ok) throw new Error(created.error.message);
const items = filterItems([created.value], { status: "active" });
```

複数のタグは `tagIds` に指定できます。在庫を増減するときは `restock` / `consume`、貸出と返却には `lendItem` / `returnItem` を使います。これらの操作は保存対象となる記録を返します。

貸出中の品目には未返却の貸出記録が必要なので、`createItem` に `status: "lent"` は指定できません（`VALIDATION_FAILED`）。`active` で作成してから `lendItem` で貸し出します。

タグの名前と色は `updateTag` で変更します。`color: null` で色を解除し、`Item.tagIds` は書き換えずに済みます。

```ts
import { createTag, updateTag } from "@utakatakyosui/btsu/models";

const tag = createTag({ name: "防災用品", color: "#336699" }, defaultContext);
if (!tag.ok) throw new Error(tag.error.message);
const renamed = updateTag(tag.value, { name: "非常用" }, defaultContext);
```

[Item と createItem の TSDoc](https://github.com/UtakataKyosui/entities-models/blob/main/packages/btsu/src/models/item.ts) · [タグの TSDoc](https://github.com/UtakataKyosui/entities-models/blob/main/packages/btsu/src/models/tag.ts) · [貸出と在庫操作の TSDoc](https://github.com/UtakataKyosui/entities-models/blob/main/packages/btsu/src/core/stock.ts) · [保存の例](/saving)
