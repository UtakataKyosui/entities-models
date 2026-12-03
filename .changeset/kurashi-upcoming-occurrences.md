---
"@utakatakyosui/kurashi": minor
---

複数タスクから UTC の半開区間 `[from, to)` 内の未処理の予定を時刻順に取得する `upcomingOccurrences` を `@utakatakyosui/kurashi/core` に追加。taskId・現地予定日・UTC の予定時刻を返し、休止・アーカイブ・終了済みを除外する。生成件数の上限（既定・最大 1000）を超えると `VALIDATION_FAILED` を返す。
