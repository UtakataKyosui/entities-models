# @utakatakyosui/kurashi

## 0.4.0

### Minor Changes

- dcb622e: Add Valibot versions of the entity schemas under a new `/valibot` entry point in each package (`@utakatakyosui/utils-core/valibot`, `@utakatakyosui/btsu/valibot`, and so on). They accept and reject the same input as the Zod schemas, produce the same output types, and freeze their output. `valibot` is an optional peer dependency, so Zod-only users are unaffected.

### Patch Changes

- Updated dependencies [dcb622e]
  - @utakatakyosui/utils-core@0.3.0

## 0.3.1

### Patch Changes

- 2d2e104: Add a license section linking to the MIT license to the package README.
- Updated dependencies [2d2e104]
  - @utakatakyosui/utils-core@0.2.1

## 0.3.0

### Minor Changes

- 632db7e: `completeTask` / `skipTask` に任意の `{ expectedDueDate }` を追加。指定した予定日が現在の `nextDueDate` と異なる場合は `INVALID_TRANSITION` を返し、次回を進めず履歴も生成しないため、再送で翌回まで処理されない。
- 9fd0cea: 複数タスクから UTC の半開区間 `[from, to)` 内の未処理の予定を時刻順に取得する `upcomingOccurrences` を `@utakatakyosui/kurashi/core` に追加。taskId・現地予定日・UTC の予定時刻を返し、休止・アーカイブ・終了済みを除外する。生成件数の上限（既定・最大 1000）を超えると `VALIDATION_FAILED` を返す。

## 0.2.1

### Patch Changes

- 5091542: Clarify validation, injected context, and when domain operations return changes for the caller to save.

## 0.2.0

### Minor Changes

- e24bc68: 生活の定期タスクのモデル、検証、Temporal API による繰り返し計算と完了・スキップ・状態管理を追加。

### Patch Changes

- 679fc53: Extract shared results, schemas, validation, context, and persistence utilities into @utakatakyosui/utils-core. Remove runtime dependencies on btsu from huku, kurashi, and utils-effect while preserving btsu's existing shared exports.
- e551708: Build ESM and TypeScript declarations with Rslib while preserving the public import paths and package dependencies.
- Updated dependencies [679fc53]
- Updated dependencies [e551708]
- Updated dependencies [520254f]
  - @utakatakyosui/utils-core@0.2.0

## 0.1.0

### Minor Changes

- 生活の定期タスクのモデル、Temporal による繰り返し計算、完了・スキップ・状態管理を追加。
