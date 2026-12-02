# Repository guidance

Read `CONTRIBUTING.md` before changing packages. This is an ESM-only TypeScript
library workspace, not a web application. Preserve the pure domain functions,
readonly models, injected clocks/IDs, and Result-based errors.

## Agent Skills

Use the relevant repository-local skill in `.agents/skills/`:

- `vitest`: tests, mocks, fixtures, and type assertions.
- `pnpm`: dependencies, workspace resolution, lockfile, and CI commands.
- `rslib-best-practices`: library builds, entry points, declarations, and package exports.
- `document-entity-schemas`: public entity schema and integration documentation.

Sources, pinned revisions, update instructions, and selection rationale are in
`.agents/skills/README.md`. Upstream examples are reference material; use this
repository's scripts, installed versions, and conventions when they differ.
Do not switch Changesets to pnpm native versioning, add CJS output, regenerate
exports, or delete the lockfile merely to match a skill example.

For Rslib, use the shared `rslib.config.mts` and each package's
`tsconfig.build.json`. The workspace uses bundleless ESM and the installed
TypeScript 7 compiler for declarations. Preserve the public export keys and
keep Effect external. The workspace uses Vitest for tests.

## Verification

Use pnpm as pinned in `package.json`. Build workspace dependencies before running
tests: `pnpm build`, then `pnpm exec vitest run <changed-test-file>` for focused
checks, or `pnpm test` for the full suite. Run `pnpm typecheck` and `pnpm lint`
for code changes. For build/export changes also run `pnpm check:package` after
building. See `CONTRIBUTING.md` for Temporal support and release requirements.

## Effect

Effect is already installed in `packages/utils-effect` at v4; do not install
`effect@latest` as a setup step. Before changing that adapter, read its source,
tests, and README. If available after installing dependencies, read
`packages/utils-effect/node_modules/effect/AGENTS.md` and consult that installed
package's source for version-specific APIs. Keep Effect out of the pure model
packages and preserve its existing peer dependency contract.
