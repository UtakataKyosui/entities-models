---

## title: 服を管理する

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

[モデルの TSDoc](https://github.com/UtakataKyosui/entities-models/blob/main/packages/huku/src/garment.ts) · [絞り込みの TSDoc](https://github.com/UtakataKyosui/entities-models/blob/main/packages/huku/src/core.ts)
