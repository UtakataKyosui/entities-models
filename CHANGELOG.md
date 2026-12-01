# entities-models

## 0.2.0

### Minor Changes

- f8ec40e: Align factory and operation behavior with the design contract (#5).
  
  - `createItem`, `createCategory`, `createLocation` and `createTag` now treat an input key whose value is `undefined` as absent, the same as omitting it. For example, `createItem({ name, quantity: undefined })` now creates an item with the default quantity 1 instead of returning `VALIDATION_FAILED`. This matches `updateItem`, where an `undefined` patch value means "keep". The input types (`CreateItemInput`, `CreateCategoryInput`, `CreateLocationInput`, `CreateTagInput`, `ItemPatch`) now accept `undefined` for their optional keys.
  - `createItem`, `createCategory`, `createLocation` and `createTag` validate the caller's input before calling `ctx.clock.now()` or `ctx.ids.generate()`, and `updateItem` validates the patched item before calling `ctx.clock.now()`. On `VALIDATION_FAILED` caused by the input, neither is called, matching the core stock operations. Only an invalid value returned by an injected clock or ID generator still fails after those calls.
  - `lendItem` already validated `borrower`, `dueAt`, `notes` and `reason` before calling the clock or ID generator (no behavior change). `docs/design.md` now documents this order and that the final `LoanSchema` check can only fail on an invalid injected clock/ID value.
  - `docs/design.md` now says that `commitChange` upserts the movement by id (so retrying the same change is safe) instead of "appends".
- 21d41a8: Add an optional `transaction` to `InventoryStore` so `commitChange` can roll back partial writes; `createInMemoryStore` implements it with a snapshot.
- 5531a3b: Add interop for the plain `Result` type without adding runtime dependencies:
  
  - `persist(result, send, options?)` in `entities-models/core`: sends the success value through an injected `send` function and returns `Promise<Result<R>>`. A thrown or rejected `send` becomes the new `SEND_FAILED` error (original error in `details.cause`); `options.parse` (e.g. `parseItem`) validates the response (`VALIDATION_FAILED` when invalid).
  - New `SEND_FAILED` error code and `sendFailed(cause)` constructor.
  - Result helpers in `entities-models`: `map`, `andThen`, `unwrapOr`, `fromPromise`.
  - New entry point `entities-models/effect` with `effect` v4 as an optional peer dependency: `toEffectResult`, `fromEffectResult`, `toEffect` and `persistEffect`. Other entry points never import `effect`.
