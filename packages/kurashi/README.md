# @utakatakyosui/kurashi

生活の定期タスクを扱うモデルと基本ロジックです。掃除、ゴミ出し、フィルター交換などの予定を、Temporal API で計算します。I/O や通知の実行はアプリ側で行います。

- `@utakatakyosui/kurashi` / `models`: 型、Zod スキーマ、作成・検証・編集、繰り返し計算
- `@utakatakyosui/kurashi/core`: 完了・スキップ、休止・再開・アーカイブ、期限到来の判定、絞り込み、共通リポジトリ

ESM のみ、型定義同梱。Node.js 22 以上かつ **`globalThis.Temporal` が使える環境**が必要です。検証環境は Node.js 26.14.0 です。Temporal のポリフィルは同梱せず、未対応環境ではアプリ側で用意してください。公開 API は日付・時刻を文字列で受け渡すため、利用側の TypeScript に Temporal の型定義は不要です。

```sh
pnpm add @utakatakyosui/kurashi
```

## 作成と完了

```ts
import { createTask, defaultContext } from "@utakatakyosui/kurashi";
import { completeTask, dueTasks } from "@utakatakyosui/kurashi/core";

const created = createTask(
  {
    title: "換気扇の掃除",
    schedule: {
      startDate: "2026-01-31",
      time: "09:00",
      timeZone: "Asia/Tokyo",
      recurrence: { frequency: "monthly", interval: 1 },
    },
  },
  defaultContext,
);

if (created.ok) {
  // 月末は 1/31 → 2/28 → 3/31。入力は変更しない。
  const change = completeTask(created.value, defaultContext);
  if (change.ok) {
    console.log(change.value.task.nextDueDate); // "2026-02-28"
    console.log(change.value.record.outcome); // "completed"
    // task と record をアプリのトランザクションで保存する。
  }
  const due = dueTasks([created.value], "2026-01-31T00:00:00.000Z");
  console.log(due); // 東京 09:00 ちょうどから対象に含む
}
```

`createTask` は `OpContext` の時刻・ID を使います。テストでは `fixedClock` / `sequentialIdGenerator` を利用できます。失敗は共通の `Result<T, DomainError>` で返します。`parseTask` / `parseTaskRecord` は JSON や永続化データの検証に使えます。`TaskId` / `TaskRecordId` はブランド付き文字列です。モデルは readonly で、スキーマ出力は凍結されます。

## 繰り返しの規則

| frequency | 設定と意味                                                                                |
| --------- | ----------------------------------------------------------------------------------------- |
| `daily`   | `startDate` から `interval` 日ごと                                                        |
| `weekly`  | `weekdays: [1, 4]` など。月曜=1〜日曜=7。開始日を含む月曜始まりの週から `interval` 週ごと |
| `monthly` | 開始日と同じ日を `interval` か月ごと。存在しない日はその月の末日に補正                    |
| `yearly`  | 開始日と同じ月日を `interval` 年ごと。2/29 は平年に 2/28、うるう年に 2/29                 |

`interval` は 1〜10000 の整数で、省略時は 1 です。`weekdays` は重複不可です。`startDate` より前は生成しません。任意の `until` はその日を含む終了日です。日付は `YYYY-MM-DD`（0000〜9999 年、ISO カレンダー）、`time` は `HH:mm`（省略時 `00:00`）、`timeZone` は Temporal が認識するタイムゾーンです。

```ts
import {
  nextOccurrence,
  occurrencesBetween,
  occurrenceInstant,
  type ScheduleInput,
} from "@utakatakyosui/kurashi";

const schedule: ScheduleInput = {
  startDate: "2026-01-01",
  time: "08:00",
  timeZone: "Asia/Tokyo",
  recurrence: { frequency: "weekly", weekdays: [1, 4] },
  until: "2026-12-31",
};

nextOccurrence(schedule); // 最初の予定日: "2026-01-01"
nextOccurrence(schedule, "2026-01-01"); // 指定日より後: "2026-01-05"
occurrencesBetween(schedule, "2026-01-01", "2026-01-07");
// 両端を含む: ["2026-01-01", "2026-01-05"]
occurrenceInstant(schedule, "2026-01-01"); // "2025-12-31T23:00:00.000Z"
```

上記はすべて `Result` を返します。`nextOccurrence` は次回がなければ成功値 `null` を返します。`occurrencesBetween` の上限は既定・最大ともに 1000 件です（第4引数で変更可）。上限を超える範囲はエラーにし、結果を切り捨てません。

`occurrenceInstant` は渡した日付とスケジュールの時刻・タイムゾーンを組み合わせます（日付が繰り返しに属するかの判定は行いません）。夏時間では Temporal の `compatible` を使い、存在しない時刻は後へ、二重になる時刻は早い方へ解決します。各回を日付から変換するので、夏時間の補正が次回の時刻に引き継がれません。[Temporal の時刻解決](https://tc39.es/proposal-temporal/docs/zoneddatetime.html)

## タスクの状態と履歴

`Task` は予定の定義と処理待ちの `nextDueDate` を持ちます。`TaskRecord` は `taskId`・`occurrenceDate`・`outcome`（`completed` / `skipped`）・`recordedAt` を持つ履歴です。

- `completeTask` / `skipTask`: 現在の予定を **1回だけ** 処理し、`{ task, record }` を返します。遅れて処理しても、完了日ではなく元のスケジュールを基準に次回を計算します。未来の予定の先行処理も可能です。
- 第3引数 `{ expectedDueDate }` で、処理したい予定日を指定できます（省略可。省略時は従来どおり現在の `nextDueDate` を処理します）。指定した日付が現在の `nextDueDate` と異なる場合は `INVALID_TRANSITION` を返し（`details` に `expectedDueDate` と `nextDueDate`）、次回を進めず履歴も作りません。応答が失われて最新の task に同じ操作を再送しても、翌回を二重に処理しません。`YYYY-MM-DD` でない値は `VALIDATION_FAILED` です。
- 期限を過ぎた回は自動で消えません。複数回を処理するには返された task に対して繰り返し操作します。
- `pauseTask` / `resumeTask`: `active` ⇄ `paused`。処理待ちの日付は保持します。
- `archiveTask`: active / paused から `archived` へ。アーカイブ後の再開はできません。
- `until` または 9999 年末を超えると `nextDueDate` は `null` になります。休止・アーカイブ・次回なしのタスクは完了やスキップができません（`INVALID_TRANSITION`）。
- `updateTask`: タイトル・メモを編集します。メモの `null` は削除を表します。履歴の意味を保つため、スケジュールを変更したい場合は既存タスクをアーカイブして新規作成します。
- `dueTasks`: 指定した UTC タイムスタンプ以前（同時刻を含む）の active タスクを入力順に返します。
- `upcomingOccurrences(tasks, from, to, limit?)`: UTC の半開区間 `[from, to)` に予定時刻が入る、active タスクの未処理の回を、`{ taskId, occurrenceDate, scheduledAt }`（現地の予定日と UTC の予定時刻）の配列として時刻順に返します。各タスクの `nextDueDate` 以降だけを対象にするため、処理済みの回は含まれません。休止・アーカイブ・次回なしのタスクは除外します。同時刻は入力順です。日付ごとに `occurrenceInstant` で時刻を決めるので、異なるタイムゾーンや夏時間でも各回の時刻が正しく並びます。件数の上限は既定・最大ともに 1000 件で、超える場合は結果を切り捨てずに `VALIDATION_FAILED` を返します。入力のタスクは変更しません。
- `filterTasks`: status とタイトル・メモの部分一致（NFKC・小文字化）で絞り込みます。

保存はアプリ側の責務です。`core` から共通の `Repository` / `createInMemoryRepository` / `getOrError` / `persist` を利用できます。同じ task を二重に完了しないよう、保存先で更新前の `nextDueDate` の一致確認と task・record の原子的な保存を行ってください。

通知・バックグラウンド実行・休日・祝日の調整・完了日基準の間隔・RRULE の読み込みは含みません。

## Valibot で使う

`@utakatakyosui/kurashi/valibot` に、このパッケージの公開スキーマの Valibot 版（`TaskSchema`・`TaskRecordSchema`・`ScheduleSchema`・`RecurrenceSchema` など）があります。Zod 版と同じ入力を受け付け、同じ出力型（ブランド型を含む）を返し、出力を凍結します。`parseWith` に渡すと `Result` で検証できます。

```ts
import { parseWith } from "@utakatakyosui/utils-core";
import { TaskSchema } from "@utakatakyosui/kurashi/valibot";

const task = parseWith(TaskSchema, JSON.parse(stored));
```

`valibot`（`^1.5.0`）は任意の peer dependency です。使う場合だけインストールしてください。Zod 版のスキーマと関数は従来どおり使えます。

## ライセンス

[MIT](https://github.com/UtakataKyosui/entities-models/blob/main/LICENSE)
