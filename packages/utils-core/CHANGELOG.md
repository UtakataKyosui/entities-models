# @utakatakyosui/utils-core

## 0.3.0

### Minor Changes

- dcb622e: Add Valibot versions of the entity schemas under a new `/valibot` entry point in each package (`@utakatakyosui/utils-core/valibot`, `@utakatakyosui/btsu/valibot`, and so on). They accept and reject the same input as the Zod schemas, produce the same output types, and freeze their output. `valibot` is an optional peer dependency, so Zod-only users are unaffected.

## 0.2.1

### Patch Changes

- 2d2e104: Add a license section linking to the MIT license to the package README.

## 0.2.0

### Minor Changes

- 679fc53: Extract shared results, schemas, validation, context, and persistence utilities into @utakatakyosui/utils-core. Remove runtime dependencies on btsu from huku, kurashi, and utils-effect while preserving btsu's existing shared exports.
- 520254f: Accept Valibot and other Standard Schema v1 schemas in `parseWith` and add `parseWithAsync` for asynchronous validation. Both helpers infer the schema output type and return validation issues in `Result`.

### Patch Changes

- e551708: Build ESM and TypeScript declarations with Rslib while preserving the public import paths and package dependencies.
