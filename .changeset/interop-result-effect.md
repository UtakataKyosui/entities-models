---
"entities-models": minor
---

Add interop for the plain `Result` type without adding runtime dependencies:

- `persist(result, send, options?)` in `entities-models/core`: sends the success value through an injected `send` function and returns `Promise<Result<R>>`. A thrown or rejected `send` becomes the new `SEND_FAILED` error (original error in `details.cause`); `options.parse` (e.g. `parseItem`) validates the response (`VALIDATION_FAILED` when invalid).
- New `SEND_FAILED` error code and `sendFailed(cause)` constructor.
- Result helpers in `entities-models`: `map`, `andThen`, `unwrapOr`, `fromPromise`.
- New entry point `entities-models/effect` with `effect` v4 as an optional peer dependency: `toEffectResult`, `fromEffectResult`, `toEffect` and `persistEffect`. Other entry points never import `effect`.
