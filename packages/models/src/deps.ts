import type { Timestamp } from "./common.js";

/**
 * Source of the current time, injected via {@link OpContext} so that logic stays pure and testable.
 *
 * @remarks
 * Use {@link systemClock} in apps and {@link fixedClock} in tests. Custom implementations must
 * return `Date.prototype.toISOString()` format, or entity validation fails.
 */
export interface Clock {
  /** Returns the current instant in `Date.prototype.toISOString()` format (see {@link Timestamp}). */
  now(): Timestamp;
}

/**
 * Source of new entity IDs, injected via {@link OpContext}.
 *
 * @remarks
 * Use {@link randomIdGenerator} in apps and {@link sequentialIdGenerator} in tests. The returned
 * string is branded by the caller (e.g. with {@link asItemId}); it is not validated beyond non-emptiness by entity schemas.
 */
export interface IdGenerator {
  /** Returns a new unique, non-empty string on every call. */
  generate(): string;
}

/**
 * Dependencies passed as the last argument to every factory and core operation.
 *
 * @remarks
 * Use {@link defaultContext} in apps. In tests build
 * `{ clock: fixedClock("2026-01-01T00:00:00.000Z"), ids: sequentialIdGenerator() }`.
 */
export interface OpContext {
  /** Time source; see {@link Clock}. */
  readonly clock: Clock;
  /** ID source; see {@link IdGenerator}. */
  readonly ids: IdGenerator;
}

/** The real clock: returns `new Date().toISOString()`. Use in apps; use {@link fixedClock} in tests. */
export const systemClock: Clock = {
  now: () => new Date().toISOString(),
};

/**
 * Generates random UUID v4 strings via `globalThis.crypto.randomUUID()` (Node ≥ 22, modern browsers).
 * Use in apps; use {@link sequentialIdGenerator} in tests.
 */
export const randomIdGenerator: IdGenerator = {
  generate: () => globalThis.crypto.randomUUID(),
};

/**
 * Production {@link OpContext}: `{ clock: systemClock, ids: randomIdGenerator }`.
 *
 * @example
 * ```ts
 * const r = createItem({ name: "Batteries", quantity: 4, unit: "pcs" }, defaultContext);
 * ```
 */
export const defaultContext: OpContext = {
  clock: systemClock,
  ids: randomIdGenerator,
};

/**
 * A {@link Clock} that always returns `at`. For deterministic tests.
 *
 * @remarks
 * `at` is not validated. It must be full `toISOString()` format including milliseconds
 * (`"2026-01-01T00:00:00.000Z"`); `"2026-01-01T00:00:00Z"` makes every factory fail with `VALIDATION_FAILED`.
 *
 * @param at - The timestamp to return from every `now()` call.
 * @returns A new Clock.
 *
 * @example
 * ```ts
 * const ctx: OpContext = { clock: fixedClock("2026-01-01T00:00:00.000Z"), ids: sequentialIdGenerator() };
 * ```
 */
export function fixedClock(at: Timestamp): Clock {
  return { now: () => at };
}

/**
 * An {@link IdGenerator} yielding `${prefix}-1`, `${prefix}-2`, ... For deterministic tests.
 *
 * @remarks
 * Each call to this function creates an independent counter starting at 1.
 *
 * @param prefix - ID prefix. Default `"id"`.
 * @returns A new IdGenerator.
 *
 * @example
 * ```ts
 * const ids = sequentialIdGenerator("item");
 * ids.generate(); // "item-1"
 * ids.generate(); // "item-2"
 * ```
 */
export function sequentialIdGenerator(prefix = "id"): IdGenerator {
  let n = 0;
  return {
    generate: () => {
      n += 1;
      return `${prefix}-${n}`;
    },
  };
}
