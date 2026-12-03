---
title: 定期タスクを管理する
---

`pnpm add @utakatakyosui/kurashi` でインストールします。以下の例は Temporal が使える Node.js 26 で実行できます。

```ts
import { createTask, defaultContext } from "@utakatakyosui/kurashi";
import { completeTask } from "@utakatakyosui/kurashi/core";

const created = createTask(
  {
    title: "フィルター掃除",
    schedule: {
      startDate: "2026-12-01",
      timeZone: "Asia/Tokyo",
      recurrence: { frequency: "daily" },
    },
  },
  defaultContext,
);
if (!created.ok) throw new Error(created.error.message);
const completed = completeTask(created.value, defaultContext);
if (!completed.ok) throw new Error(completed.error.message);
const { task, record } = completed.value;
```

`task` は次の予定を持つ更新済みタスク、`record` は今回の履歴です。実際のアプリでは両方を原子的に保存します。通信の再試行を扱う方法は [保存のガイド](/saving) を参照してください。

## 再送と今後の予定

`completeTask` / `skipTask` の第3引数に `{ expectedDueDate }` を渡すと、処理したい予定日を指定できます。現在の `nextDueDate` と違う場合は `INVALID_TRANSITION` を返し、次回を進めず履歴も作りません。通信の再送で同じ回を二重に処理するのを防げます。

`upcomingOccurrences(tasks, from, to)` は、UTC の半開区間 `[from, to)` に入る active タスクの未処理の回を、時刻順に返します。通知や今週の予定表に使えます。

```ts
import { upcomingOccurrences } from "@utakatakyosui/kurashi/core";

const upcoming = upcomingOccurrences(
  [created.value],
  "2026-12-01T00:00:00.000Z",
  "2026-12-08T00:00:00.000Z",
);
if (!upcoming.ok) throw new Error(upcoming.error.message);
// [{ taskId, occurrenceDate: "2026-12-01", scheduledAt: "2026-11-30T15:00:00.000Z" }, ...]
```

[モデルの TSDoc](https://github.com/UtakataKyosui/entities-models/blob/main/packages/kurashi/src/models.ts) · [タスク操作の TSDoc](https://github.com/UtakataKyosui/entities-models/blob/main/packages/kurashi/src/core.ts)
