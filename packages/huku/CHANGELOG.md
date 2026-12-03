# @utakatakyosui/huku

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
