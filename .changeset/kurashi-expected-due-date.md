---
"@utakatakyosui/kurashi": minor
---

`completeTask` / `skipTask` に任意の `{ expectedDueDate }` を追加。指定した予定日が現在の `nextDueDate` と異なる場合は `INVALID_TRANSITION` を返し、次回を進めず履歴も生成しないため、再送で翌回まで処理されない。
