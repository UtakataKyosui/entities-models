# 初期実装計画（履歴）

この文書は、持ち物管理ライブラリの初期実装時のタスク分割を保存したものです。以下のパッケージ名・担当範囲・依存導入方針は当時の計画であり、現在の開発手順ではありません。

現在の構成は [README](../README.md)、設計は [design.md](design.md)、開発手順は [CONTRIBUTING.md](../CONTRIBUTING.md)、未対応の課題は [follow-ups.md](follow-ups.md) を参照してください。

Goal: package the data models and basic logic of an item-management app as TypeScript npm packages.

## Packages

| Package                   | Role                                                                      |
| ------------------------- | ------------------------------------------------------------------------- |
| `@entities-models/models` | Entity types and runtime schemas (validation)                             |
| `@entities-models/core`   | Pure domain logic built on `models` (stock operations, query, repository) |

## Tasks

| ID  | Group | Task                                                      | Depends on | Done when                                                                            |
| --- | ----- | --------------------------------------------------------- | ---------- | ------------------------------------------------------------------------------------ |
| T1  | G1    | Scaffold pnpm workspace + write `docs/design.md` contract | -          | `pnpm -r build && pnpm -r test` passes on placeholder code; design doc exists        |
| T2  | G2    | Implement `models` (types + schemas)                      | T1         | typecheck passes; schema tests cover valid/invalid input                             |
| T3a | G3    | `core`: stock & lifecycle operations                      | T2         | own tests pass                                                                       |
| T3b | G3    | `core`: query (filter/search/sort/aggregate)              | T2         | own tests pass                                                                       |
| T3c | G3    | `core`: repository interface + in-memory implementation   | T2         | own tests pass                                                                       |
| T4  | G4    | Wire exports, README, CI, packaging verification          | T3a-c      | `publint` / `attw` clean; tarballs install and import in a fresh project (TS + Node) |

G3 tasks run in parallel; each owns its own source and test file and does not touch `index.ts`, `package.json` or tsconfig.

## Conventions for all tasks

- Pure functions, immutable updates, no I/O.
- Time and ID generation are injected (`now()`, `generateId()`); never call `Date.now()` / `crypto.randomUUID()` inline in logic.
- Library versions are installed as latest and their APIs checked against installed docs, not memory.
