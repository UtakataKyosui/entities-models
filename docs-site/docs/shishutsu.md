---
title: 支出予定を管理する
---

`pnpm add @utakatakyosui/shishutsu` でインストールします。

```ts
import { createExpensePlan, defaultContext } from "@utakatakyosui/shishutsu";
import {
  markExpensePurchased,
  totalPlannedByCurrency,
} from "@utakatakyosui/shishutsu/core";

const created = createExpensePlan(
  {
    title: "冷蔵庫",
    estimate: { amount: "128000.50", currency: "JPY" },
    deadline: "2027-03-31",
  },
  defaultContext,
);
if (!created.ok) throw new Error(created.error.message);
const totals = totalPlannedByCurrency([created.value]);
// { ok: true, value: [{ amount: "128000.5", currency: "JPY" }] }
const purchased = markExpensePurchased(
  created.value,
  { date: "2027-02-11" },
  defaultContext,
);
if (!purchased.ok) throw new Error(purchased.error.message);
```

金額は `"128000.50"` のような 10 進数の文字列で渡し、検証後は `"128000.5"` に正規化されます。数値ではなく文字列で扱うため、`0.1` と `0.2` の合計も `"0.3"` になります。購入時の金額を省略すると見積額で記録します。購入後の予定は `planned` の合計から外れるので、保存結果で一覧と合計を再計算します。

[モデルの TSDoc](https://github.com/UtakataKyosui/entities-models/blob/main/packages/shishutsu/src/models.ts) · [購入・合計の TSDoc](https://github.com/UtakataKyosui/entities-models/blob/main/packages/shishutsu/src/core.ts)
