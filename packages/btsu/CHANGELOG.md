# @utakatakyosui/btsu

## 0.4.0

### Minor Changes

- dcb622e: Add Valibot versions of the entity schemas under a new `/valibot` entry point in each package (`@utakatakyosui/utils-core/valibot`, `@utakatakyosui/btsu/valibot`, and so on). They accept and reject the same input as the Zod schemas, produce the same output types, and freeze their output. `valibot` is an optional peer dependency, so Zod-only users are unaffected.

### Patch Changes

- Updated dependencies [dcb622e]
  - @utakatakyosui/utils-core@0.3.0

## 0.3.0

### Minor Changes

- ee41e0c: Add `updateTag` and `TagPatch` to `@utakatakyosui/btsu/models`. An existing tag can be renamed and recolored while keeping its `id` and `createdAt`; `color: null` removes the color, and `updatedAt` comes from the injected clock. Invalid names or colors return `VALIDATION_FAILED` and leave the original tag unchanged.

### Patch Changes

- 916c363: `createItem` now rejects `status: "lent"` with `VALIDATION_FAILED`, so a lent item can no longer be created without the open `Loan` that `returnItem` needs. Create the item as `active` and call `lendItem`. `"lent"` is removed from the type of `CreateItemInput.status`. `parseItem` still accepts stored lent items.

## 0.2.1

### Patch Changes

- 5091542: Clarify validation, injected context, and when domain operations return changes for the caller to save.

## 0.2.0

### Minor Changes

- 520254f: Accept Valibot and other Standard Schema v1 schemas in `parseWith` and add `parseWithAsync` for asynchronous validation. Both helpers infer the schema output type and return validation issues in `Result`.

### Patch Changes

- 679fc53: Extract shared results, schemas, validation, context, and persistence utilities into @utakatakyosui/utils-core. Remove runtime dependencies on btsu from huku, kurashi, and utils-effect while preserving btsu's existing shared exports.
- b6d745a: 利用方法とスキーマ連携の詳細をパッケージの README に集約し、リポジトリ全体の案内と分離しました。
- e551708: Build ESM and TypeScript declarations with Rslib while preserving the public import paths and package dependencies.
- Updated dependencies [679fc53]
- Updated dependencies [e551708]
- Updated dependencies [520254f]
  - @utakatakyosui/utils-core@0.2.0

## 0.1.2

### Patch Changes

- 5c32bd8: Document the exported entity schemas and how to use them with existing OpenAPI definitions and Drizzle tables in the README and public API documentation.

## 0.1.1

### Patch Changes

- 562f886: Publish from GitHub Actions using npm Trusted Publishing with build provenance.

## 0.1.0

### Minor Changes

- ab335e4: Publish the models and core as `@utakatakyosui/btsu/models` and `@utakatakyosui/btsu/core`, with Effect adapters in the separate `@utakatakyosui/btsu-effect` package.

### Patch Changes

- c63734f: Trim the README to what package users need; development and release docs moved to CONTRIBUTING.md.
