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

## 購入時期の目安を出す

```ts
import { suggestPurchaseMonths } from "@utakatakyosui/shishutsu/core";

const suggestions = suggestPurchaseMonths(
  [created.value],
  [{ currency: "JPY", balance: "90000", monthlySavings: "3000" }],
  "2026-11",
);
// 不足額 38000.5 ÷ 3000 → 13 か月後
// value[0]: { suggestedMonth: "2027-12", reason: "affordable", meetsDeadline: false, ... }
```

`planned` の予定を優先度・期限の順に並べ、同じ通貨の累計額を残高と毎月の積立で賄える最初の月（`YYYY-MM`）を返します。積立は `startMonth` の翌月から毎月入るものとし、必要な月数は不足額 ÷ 積立額の切り上げです。`earliestDate` の月より前は提案しません。積立額が 0 で賄えない場合は `insufficient_savings`、その通貨の資金がない場合は `no_funds` になり、月は `null` です。`meetsDeadline` は提案月が期限の月以前かどうかを表します。現在の月はアプリ側で渡します。

利息や収入の変動を考慮しない簡単な目安です。資産を詳しく表すモデルは今後追加する予定です。

[モデルの TSDoc](https://github.com/UtakataKyosui/entities-models/blob/main/packages/shishutsu/src/models.ts) · [購入・合計の TSDoc](https://github.com/UtakataKyosui/entities-models/blob/main/packages/shishutsu/src/core.ts) · [購入時期の目安の TSDoc](https://github.com/UtakataKyosui/entities-models/blob/main/packages/shishutsu/src/affordability.ts)
