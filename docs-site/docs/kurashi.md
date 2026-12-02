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

[モデルの TSDoc](https://github.com/UtakataKyosui/entities-models/blob/main/packages/kurashi/src/models.ts) · [タスク操作の TSDoc](https://github.com/UtakataKyosui/entities-models/blob/main/packages/kurashi/src/core.ts)
