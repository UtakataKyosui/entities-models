# @utakatakyosui/kurashi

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
