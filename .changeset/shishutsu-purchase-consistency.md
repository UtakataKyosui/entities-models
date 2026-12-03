---
"@utakatakyosui/shishutsu": patch
---

`markExpensePurchased` が、購入額の通貨が見積額と異なる場合と、購入日が予定の作成日より前の場合に、時刻を取得する前に `VALIDATION_FAILED` を返すようにした。`updateExpensePlan` が `planned` 以外の予定に返す `INVALID_TRANSITION` の `details` を `{ from, to: "planned" }` にし、状態遷移の関数と形を揃えた。
