import type { DomainError } from "./errors.js";

/**
 * Outcome of a fallible operation. Functions in this entry point (and `entities-models/core`)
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
