---
title: 服を管理する
---

`pnpm add @utakatakyosui/huku` でインストールします。

```ts
import { createGarment, defaultContext } from "@utakatakyosui/huku";
import { filterGarments } from "@utakatakyosui/huku/core";

const created = createGarment(
  { name: "白いシャツ", category: "トップス", brand: "サンプル商店" },
  defaultContext,
);
if (!created.ok) throw new Error(created.error.message);
const tops = filterGarments([created.value], { category: "トップス" });
```

種類は必須で、ブランドは任意のラベルです。`updateGarment` でブランドを変更したら、保存結果で詳細を更新し、変更前後のブランド別一覧と件数を再取得するか、保存済みのデータから再計算します。

## 手放した服と選択候補

譲渡・売却・処分した服は、削除せずに `disposeGarment` で記録します。`reason` は `given` / `sold` / `discarded` / `other`、`date` は `YYYY-MM-DD` で、省略すると注入した時計の UTC の日付を使います。`restoreGarment` で現役に戻せます。`filterGarments` の `disposed` で、現役の服だけ、手放した服だけに絞り込めます。

```ts
import { disposeGarment } from "@utakatakyosui/huku";
import { suggestGarmentLabels } from "@utakatakyosui/huku/core";

const disposed = disposeGarment(created.value, { reason: "given" }, defaultContext);
if (!disposed.ok) throw new Error(disposed.error.message);
const active = filterGarments([disposed.value], { disposed: false });

const { brands, categories } = suggestGarmentLabels([created.value]);
// brands: [{ label: "サンプル商店", count: 1 }]
```

`suggestGarmentLabels` は、使われているブランドとカテゴリを件数つきで返します。件数の降順、同じなら `label` の昇順です。入力欄の選択候補に使えます。

[モデルの TSDoc](https://github.com/UtakataKyosui/entities-models/blob/main/packages/huku/src/garment.ts) · [絞り込みの TSDoc](https://github.com/UtakataKyosui/entities-models/blob/main/packages/huku/src/core.ts)
