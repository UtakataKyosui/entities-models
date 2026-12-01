import type { DomainError } from "./errors.js";

/**
 * Outcome of a fallible operation. Functions in this entry point (and `@utakatakyosui/btsu/core`)
 * return a `Result` instead of throwing.
 *
 * @remarks
 * Narrow on `r.ok`: `true` → `r.value`, `false` → `r.error` (a {@link DomainError} by default).
 * Branch on `r.error.code`, not on the human-readable message.
 *
 * @example
 * ```ts
 * const r = parseItem(json);
 * if (!r.ok) {
 *   console.error(r.error.code, r.error.message);
 * } else {
 *   console.log(r.value.name);
 * }
 * ```
 */
export type Result<T, E = DomainError> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: E };

/**
 * Builds a success {@link Result}.
 *
 * @param value - The success value.
 * @returns `{ ok: true, value }`.
 */
export function ok<T>(value: T): { readonly ok: true; readonly value: T } {
  return { ok: true, value };
}

/**
 * Builds a failure {@link Result}. Usually called as `err(domainError(code, message, details))`.
 *
 * @param error - The error value.
 * @returns `{ ok: false, error }`.
 * @see {@link domainError}
 */
export function err<E>(error: E): { readonly ok: false; readonly error: E } {
  return { ok: false, error };
}

/**
 * Type guard for the success branch; equivalent to checking `r.ok`.
 *
 * @param r - The result to test.
 * @returns `true` when `r` is a success.
 */
export function isOk<T, E>(
  r: Result<T, E>,
): r is { readonly ok: true; readonly value: T } {
  return r.ok;
}

/**
 * Type guard for the failure branch; equivalent to checking `!r.ok`.
 *
 * @param r - The result to test.
 * @returns `true` when `r` is a failure.
 */
export function isErr<T, E>(
  r: Result<T, E>,
): r is { readonly ok: false; readonly error: E } {
  return !r.ok;
}

/**
 * Transforms the success value of a {@link Result}; a failure is returned unchanged.
 *
 * @param r - The result to transform.
 * @param f - Called with the success value. Must not throw.
 * @returns `ok(f(r.value))` on success, otherwise `r` itself.
 *
 * @example
 * ```ts
 * const name = map(parseItem(json), (item) => item.name); // Result<string>
 * ```
 */
export function map<T, U, E = never>(
  r: Result<T, E>,
  f: (value: T) => U,
): Result<U, E> {
  return r.ok ? ok(f(r.value)) : r;
}

/**
 * Chains a fallible step after a successful {@link Result} (also known as `flatMap` / `bind`).
 * A failure short-circuits: `f` is not called and the failure is returned unchanged.
 *
 * @param r - The result to continue from.
 * @param f - Called with the success value; returns the next result.
 * @returns `f(r.value)` on success, otherwise `r` itself.
 *
 * @example
 * ```ts
 * const r = andThen(parseItem(json), (item) => consume(item, { amount: 1 }, defaultContext));
 * ```
 */
export function andThen<T, U, E = never, F = E>(
  r: Result<T, E>,
  f: (value: T) => Result<U, F>,
): Result<U, E | F> {
  return r.ok ? f(r.value) : r;
}

/**
 * Returns the success value, or `fallback` for a failure.
 *
 * @param r - The result to unwrap.
 * @param fallback - Value returned when `r` is a failure.
 * @returns `r.value` or `fallback`.
 *
 * @example
 * ```ts
 * const quantity = unwrapOr(map(parseItem(json), (i) => i.quantity), 0);
 * ```
 */
export function unwrapOr<T, U = T, E = unknown>(
  r: Result<T, E>,
  fallback: U,
): T | U {
  return r.ok ? r.value : fallback;
}

/**
 * Converts a promise into a promise of {@link Result} that never rejects.
 *
 * @remarks
 * A resolved value becomes `ok(value)`. A rejection becomes `err(mapError(reason))`, or
 * `err(reason)` (typed `unknown`) when `mapError` is omitted. To turn a failed I/O call into a
 * {@link DomainError}, pass {@link sendFailed}; `persist` in `@utakatakyosui/utils-core` does this for you.
 *
 * @param promise - The promise (or thenable) to settle.
 * @param mapError - Optional mapping from the rejection reason to the error value.
 * @returns A promise that always resolves to a `Result`.
 *
 * @example
 * ```ts
 * const r = await fromPromise(fetch(url).then((res) => res.json()), sendFailed);
 * if (!r.ok) console.error(r.error.code); // "SEND_FAILED"
 * ```
 */
export function fromPromise<T>(
  promise: PromiseLike<T>,
): Promise<Result<T, unknown>>;
export function fromPromise<T, E>(
  promise: PromiseLike<T>,
  mapError: (reason: unknown) => E,
): Promise<Result<T, E>>;
export function fromPromise<T, E>(
  promise: PromiseLike<T>,
  mapError?: (reason: unknown) => E,
): Promise<Result<T, unknown>> {
  return Promise.resolve(promise).then(
    (value) => ok(value),
    (reason: unknown) => err(mapError ? mapError(reason) : reason),
  );
}
