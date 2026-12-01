# Follow-ups

Open tasks to file as GitHub issues.

## Upgrade TypeScript to 7.1 to remove the tsdown tsgo deprecation warning

`pnpm -r build` prints a warning from rolldown-plugin-dts that the `tsgo` generator on TypeScript 7.0 is deprecated. The build succeeds.

- `dts.generator: "oxc"` requires `--isolatedDeclarations` (TS9010): every zod-inferred export would need an explicit type annotation.
- `generator: "tsc"` needs the TypeScript JS API, which 7.0 does not provide.
- Only TypeScript 7.1+ resolves it (as of 2026-12-01 only `7.1.0-beta` exists).

Done when: TypeScript is on 7.1 stable, `pnpm -r build` prints no warning, and build / typecheck / test / `check:package` pass.

## Transaction support for `commitChange`

`commitChange` in `@entities-models/core` calls `save` for item, movement and loan one after another. If a write fails midway, earlier writes remain. This is harmless for the in-memory store but can leave a database-backed `InventoryStore` inconsistent.

Proposal: add an optional `transaction(fn)` to `InventoryStore`; when present, `commitChange` performs its writes inside it.

Done when: a transaction boundary can be injected, and a test shows writes are rolled back when one fails midway.
