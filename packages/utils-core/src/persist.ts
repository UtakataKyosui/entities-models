import { type DomainError, sendFailed } from "./errors.js";
import { fromPromise, type Result } from "./result.js";

/**
 * Sends a value somewhere (HTTP, IndexedDB, a message queue, ...) and resolves with the response.
 * Used by {@link persist}. May return the response directly or a promise of it, and may throw or reject.
 *
 * @example
 * ```ts
 * const send: Send<Item, unknown> = (item) => axios.post("/api/items", item).then((r) => r.data);
 * ```
 */
export type Send<T, R> = (value: T) => R | PromiseLike<R>;

/** Options for {@link persist}. */
export interface PersistOptions<R> {
  /**
   * Validates the response of `send`, e.g. `parseItem`. When it returns a failure (normally
   * `VALIDATION_FAILED`), that failure is the result of `persist`.
   */
  readonly parse: (response: unknown) => Result<R>;
}

/**
 * Sends the success value of a {@link Result} through an injected `send` function. Bridges the pure,
 * synchronous factories and operations to I/O without depending on any HTTP client.
 *
 * @remarks
 * - `result` is a failure → resolves to `result` unchanged; `send` is not called.
 * - `send` throws or rejects → resolves to `err(SEND_FAILED)` with the thrown/rejected value in
 *   `error.details.cause` (see `sendFailed`).
 * - `options.parse` given → the response is validated with it; a failure from `parse`
 *   (e.g. `VALIDATION_FAILED`) is returned as-is. Without `parse` the response is trusted and typed
 *   as the return type of `send`.
 *
 * The returned promise never rejects because of `send`. `options.parse` is expected not to throw
 * (`parseItem` and friends never do); if it does, the error propagates as a rejection.
 *
 * @param result - Usually the output of a factory (`createItem`) or an operation.
 * @param send - Performs the I/O, e.g. `(item) => axios.post(url, item).then((r) => r.data)`.
 * @param options - Optional response validation.
 * @returns A promise of `ok(response)` or `err(error)`.
 *
 * @example
 * ```ts
 * import axios from "axios";
 * import { createItem, defaultContext, parseItem } from "@utakatakyosui/btsu/models";
 * import { persist } from "@utakatakyosui/utils-core";
 *
 * const saved = await persist(
 *   createItem({ name: "Milk", quantity: 2 }, defaultContext),
 *   (item) => axios.post("/api/items", item).then((r) => r.data),
 *   { parse: parseItem },
 * );
 * if (!saved.ok) console.error(saved.error.code); // VALIDATION_FAILED | SEND_FAILED | ...
 * ```
 */
export function persist<T, R, E = DomainError>(
  result: Result<T, E>,
  send: Send<T, unknown>,
  options: PersistOptions<R>,
): Promise<Result<R, E | DomainError>>;
export function persist<T, R, E = DomainError>(
  result: Result<T, E>,
  send: Send<T, R>,
  options?: undefined,
): Promise<Result<R, E | DomainError>>;
export async function persist<T, R, E = DomainError>(
  result: Result<T, E>,
  send: Send<T, unknown>,
  options?: PersistOptions<R>,
): Promise<Result<unknown, E | DomainError>> {
  if (!result.ok) return result;
  const value = result.value;
  const sent = await fromPromise(
    new Promise<unknown>((resolve) => resolve(send(value))),
    sendFailed,
  );
  if (!sent.ok || options === undefined) return sent;
  return options.parse(sent.value);
}
