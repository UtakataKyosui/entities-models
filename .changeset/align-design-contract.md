---
"entities-models": minor
---

Align factory and operation behavior with the design contract (#5).

- `createItem`, `createCategory`, `createLocation` and `createTag` now treat an input key whose value is `undefined` as absent, the same as omitting it. For example, `createItem({ name, quantity: undefined })` now creates an item with the default quantity 1 instead of returning `VALIDATION_FAILED`. This matches `updateItem`, where an `undefined` patch value means "keep". The input types (`CreateItemInput`, `CreateCategoryInput`, `CreateLocationInput`, `CreateTagInput`, `ItemPatch`) now accept `undefined` for their optional keys.
- `createItem`, `createCategory`, `createLocation` and `createTag` validate the caller's input before calling `ctx.clock.now()` or `ctx.ids.generate()`, and `updateItem` validates the patched item before calling `ctx.clock.now()`. On `VALIDATION_FAILED` caused by the input, neither is called, matching the core stock operations. Only an invalid value returned by an injected clock or ID generator still fails after those calls.
- `lendItem` already validated `borrower`, `dueAt`, `notes` and `reason` before calling the clock or ID generator (no behavior change). `docs/design.md` now documents this order and that the final `LoanSchema` check can only fail on an invalid injected clock/ID value.
- `docs/design.md` now says that `commitChange` upserts the movement by id (so retrying the same change is safe) instead of "appends".
