/**
 * Shared adapters for converting domain {@link Result} values to and from
 * [Effect](https://effect.website) v4 (`@utakatakyosui/utils-effect`).
 *
 * @remarks
 * Works with results from both `@utakatakyosui/btsu` and `@utakatakyosui/huku`.
 * Requires `effect` (`^4.1.7`) as a peer dependency.
 *
 * - {@link toEffectResult} / {@link fromEffectResult} — convert to and from `effect/Result`.
 * - {@link toEffect} — lift a `Result` into `Effect<T, E>`.
 * - {@link persistEffect} — the Effect version of `persist` from `@utakatakyosui/btsu/core`.
 *
 * @example
 * ```ts
 * import { Effect } from "effect";
 * import { createItem, defaultContext, parseItem } from "@utakatakyosui/btsu/models";
 * import { toEffect } from "@utakatakyosui/utils-effect";
 *
 * const program = toEffect(createItem({ name: "Milk" }, defaultContext)).pipe(
 *   Effect.map((item) => item.name),
 * );
 * await Effect.runPromise(program); // "Milk"
 * ```
 *
 * @packageDocumentation
 */

import {
  type PersistOptions,
  persist,
  type Send,
} from "@utakatakyosui/btsu/core";
import {
  type DomainError,
  err,
  ok,
  type Result,
} from "@utakatakyosui/btsu/models";
import * as Effect from "effect/Effect";
import * as EffectResult from "effect/Result";

/**
 * Converts a {@link Result} into an `effect/Result` (`Result.succeed` / `Result.fail`).
 *
 * @param result - `{ ok: true, value }` or `{ ok: false, error }`.
 * @returns `Result.succeed(value)` or `Result.fail(error)`.
 *
 * @example
 * ```ts
 * import { Result } from "effect";
 * const r = toEffectResult(parseItem(json));
 * if (Result.isSuccess(r)) console.log(r.success.name);
 * ```
 */
export function toEffectResult<T, E = DomainError>(
  result: Result<T, E>,
): EffectResult.Result<T, E> {
  return result.ok
    ? EffectResult.succeed(result.value)
    : EffectResult.fail(result.error);
}

/**
 * Converts an `effect/Result` back into this package's plain, JSON-serializable {@link Result}.
 *
 * @param result - An `effect/Result` (`Success` or `Failure`).
 * @returns `ok(result.success)` or `err(result.failure)`.
 *
 * @example
 * ```ts
 * import { Result } from "effect";
 * fromEffectResult(Result.succeed(1)); // { ok: true, value: 1 }
 * ```
 */
export function fromEffectResult<T, E>(
  result: EffectResult.Result<T, E>,
): Result<T, E> {
  return EffectResult.isSuccess(result)
    ? ok(result.success)
    : err(result.failure);
}

/**
 * Lifts a {@link Result} into an `Effect` that succeeds with `value` or fails with `error`
 * (a {@link DomainError} by default) in the typed error channel.
 *
 * @param result - The result to lift.
 * @returns `Effect<T, E>`.
 *
 * @example
 * ```ts
 * const program = Effect.gen(function* () {
 *   const item = yield* toEffect(createItem({ name: "Milk" }, defaultContext));
 *   return item.id;
 * });
 * ```
 */
export function toEffect<T, E = DomainError>(
  result: Result<T, E>,
): Effect.Effect<T, E> {
  return Effect.fromResult(toEffectResult(result));
}

/**
 * The Effect version of `persist` from `@utakatakyosui/btsu/core`: sends the success value of `result`
 * through `send` when the effect runs.
 *
 * @remarks
 * Lazy: `send` is not called until the effect is run. Failures go to the typed error channel and
 * are the same as `persist`: the original failure of `result` (send is not called), `SEND_FAILED`
 * with `details.cause` when `send` throws or rejects, or the failure from `options.parse`
 * (e.g. `VALIDATION_FAILED`). The effect never dies because of `send`.
 *
 * @param result - Usually the output of a factory (`createItem`) or an operation.
 * @param send - Performs the I/O, e.g. `(item) => axios.post(url, item).then((r) => r.data)`.
 * @param options - Optional response validation, e.g. `{ parse: parseItem }`.
 * @returns `Effect<R, E | DomainError>`.
 *
 * @example
 * ```ts
 * const saved = persistEffect(
 *   createItem({ name: "Milk" }, defaultContext),
 *   (item) => axios.post("/api/items", item).then((r) => r.data),
 *   { parse: parseItem },
 * );
 * const item = await Effect.runPromise(saved);
 * ```
 */
export function persistEffect<T, R, E = DomainError>(
  result: Result<T, E>,
  send: Send<T, unknown>,
  options: PersistOptions<R>,
): Effect.Effect<R, E | DomainError>;
export function persistEffect<T, R, E = DomainError>(
  result: Result<T, E>,
  send: Send<T, R>,
  options?: undefined,
): Effect.Effect<R, E | DomainError>;
export function persistEffect<T, R, E = DomainError>(
  result: Result<T, E>,
  send: Send<T, unknown>,
  options?: PersistOptions<R>,
): Effect.Effect<unknown, E | DomainError> {
  return Effect.flatMap(
    Effect.promise(() =>
      options === undefined
        ? persist(result, send)
        : persist(result, send, options),
    ),
    (r) => toEffect(r),
  );
}
