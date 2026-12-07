# @utakatakyosui/huku

## 0.3.0

### Minor Changes

- dcb622e: Add Valibot versions of the entity schemas under a new `/valibot` entry point in each package (`@utakatakyosui/utils-core/valibot`, `@utakatakyosui/btsu/valibot`, and so on). They accept and reject the same input as the Zod schemas, produce the same output types, and freeze their output. `valibot` is an optional peer dependency, so Zod-only users are unaffected.

### Patch Changes

- Updated dependencies [dcb622e]
  - @utakatakyosui/utils-core@0.3.0

## 0.2.1

### Patch Changes

- 2d2e104: Add a license section linking to the MIT license to the package README.
- Updated dependencies [2d2e104]
  - @utakatakyosui/utils-core@0.2.1

## 0.2.0

### Minor Changes

- 4e49e4b: 手放した服の記録 `disposal`（理由と日付）と、記録・取り消しを行う `disposeGarment`・`restoreGarment` を追加。`filterGarments` の `disposed` で現役の服だけ、または手放した服だけを絞り込めます。`disposal` のない既存の保存データは現役の服として読み込めます。
- db8c7a2: 渡した服からブランド別・カテゴリ別の件数を取得する `suggestGarmentLabels` を追加。同じラベルは 1 つの候補にまとめ、ブランド未設定の服は含めず、件数の降順・ラベルの昇順で並べます。

## 0.1.2

### Patch Changes

- 5091542: Clarify validation, injected context, and when domain operations return changes for the caller to save.

## 0.1.1

### Patch Changes

- cdedfbf: Document how to use the garment model with existing OpenAPI definitions and Drizzle tables.
- 679fc53: Extract shared results, schemas, validation, context, and persistence utilities into @utakatakyosui/utils-core. Remove runtime dependencies on btsu from huku, kurashi, and utils-effect while preserving btsu's existing shared exports.
- e551708: Build ESM and TypeScript declarations with Rslib while preserving the public import paths and package dependencies.
- Updated dependencies [679fc53]
- Updated dependencies [e551708]
- Updated dependencies [520254f]
  - @utakatakyosui/utils-core@0.2.0

## 0.1.0

### Minor Changes

- 75192ea: Add a garment model with a branded ID, Zod validation, creation and update helpers, and wardrobe filtering. Publish the shared Effect v4 adapters for items and garments as `@utakatakyosui/utils-effect`.

### Patch Changes

- Updated dependencies [5c32bd8]
  - @utakatakyosui/btsu@0.1.2
