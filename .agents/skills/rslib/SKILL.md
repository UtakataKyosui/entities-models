---

name: rslib
description: Maintain the Rslib ESM build, TypeScript declarations, and published entry points for the entities-models workspace.
---

# Build and verify the workspace libraries

- Read the shared [Rslib config](../../../rslib.config.mts), the target package's `tsconfig.build.json` and `package.json`, and the [development guide](../../../CONTRIBUTING.md).
- Run `pnpm build` from the workspace root when public types or dependencies are involved. The recursive build emits `utils-core` before its dependents resolve its built declarations.
- Rslib emits one ESM module per source file and preserves paths relative to `src`. The matching `.js` and `.d.ts` files are covered by the package's `type: module`. Keep the test exclusions in the Rslib entry glob and build tsconfig aligned.
- Keep public `exports` keys stable and point each `types` and `import` condition at the same built module. Keep external dependencies declared in the package that imports them. In particular, Effect is an external peer of `utils-effect`.
- Verify build or export changes with `pnpm build`, `pnpm typecheck`, `pnpm test`, `pnpm lint`, and `pnpm check:package`. Exercise the relevant package import from the built output if the change alters resolution or module identity.

Consult the upstream [Rslib output defaults](https://rslib.rs/config/default-behavior) and [declaration configuration](https://rslib.rs/config/lib/dts) for version-specific details.
