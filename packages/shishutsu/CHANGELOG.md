# @utakatakyosui/shishutsu

## 0.2.0

### Minor Changes

- dcb622e: Add Valibot versions of the entity schemas under a new `/valibot` entry point in each package (`@utakatakyosui/utils-core/valibot`, `@utakatakyosui/btsu/valibot`, and so on). They accept and reject the same input as the Zod schemas, produce the same output types, and freeze their output. `valibot` is an optional peer dependency, so Zod-only users are unaffected.

### Patch Changes

- Updated dependencies [dcb622e]
  - @utakatakyosui/utils-core@0.3.0

## 0.1.2

### Patch Changes

- 2d2e104: Add a license section linking to the MIT license to the package README.
- Updated dependencies [2d2e104]
  - @utakatakyosui/utils-core@0.2.1

## 0.1.1

### Patch Changes

- b85bd31: `markExpensePurchased` が、購入額の通貨が見積額と異なる場合と、購入日が予定の作成日より前の場合に、時刻を取得する前に `VALIDATION_FAILED` を返すようにした。`updateExpensePlan` が `planned` 以外の予定に返す `INVALID_TRANSITION` の `details` を `{ from, to: "planned" }` にし、状態遷移の関数と形を揃えた。

## 0.1.0

### Minor Changes

- 2566279: 支出予定のモデル、検証、decimal.js による 10 進数金額の正確な合計と購入・取り消し・再開の状態管理、登録した資金（残高と毎月の積立額）から購入時期の目安を出す `suggestPurchaseMonths`、資産（`Asset`）のモデルと、登録した資産から購入時期の目安を出す `suggestPurchaseMonthsFromAssets` を追加。
