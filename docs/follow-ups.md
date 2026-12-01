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

## Complete the release setup and verify the release flow end to end

`.github/workflows/publish.yml` has only been run in the "no changesets, publishing disabled" state (`select-mode` succeeded, other jobs skipped). The version-PR and publish paths have not run yet.

Remaining manual steps (README "初回セットアップ"): create the npm org `entities-models`, publish 0.1.0 manually with `pnpm publish -r`, configure trusted publishing (`publish.yml`, environment `npm`) for both packages, enable "Allow GitHub Actions to create and approve pull requests", and set the repository variable `NPM_PUBLISH=true`.

Done when: a PR with a changeset produces a "chore: version packages" PR, and merging it publishes both packages to npm with provenance and creates GitHub Releases.

## Align factory and operation behavior with the design contract

Found while writing TSDoc. Current behavior is documented as-is; changing it alters the public API.

- `createItem({ quantity: undefined })` returns `VALIDATION_FAILED` because the input is spread over the defaults, while `updateItem` treats an explicit `undefined` as "keep". Decide one rule for explicit `undefined`.
- `createItem` / `createCategory` / `createLocation` / `createTag` call `clock.now()` and `ids.generate()` even when validation fails, and `updateItem` always calls `clock.now()`. Core operations call neither on failure.
- `lendItem` validates the finished loan against `LoanSchema` after the clock and ID generator are called, so an invalid injected value yields `VALIDATION_FAILED` after both calls.
- `docs/design.md` says `commitChange` "appends" the movement; the code upserts by movement id (retrying the same change is safe).

Done when: each item is either changed (with tests and a changeset) or the design is updated to match the code.
