import type { Timestamp } from "./common.js";

export interface Clock {
  /** Must return `Date.prototype.toISOString()` format. */
  now(): Timestamp;
}

export interface IdGenerator {
  /** Returns a unique, non-empty string. */
  generate(): string;
}

export interface OpContext {
  readonly clock: Clock;
  readonly ids: IdGenerator;
}

export const systemClock: Clock = {
  now: () => new Date().toISOString(),
};

export const randomIdGenerator: IdGenerator = {
  generate: () => globalThis.crypto.randomUUID(),
};

export const defaultContext: OpContext = {
  clock: systemClock,
  ids: randomIdGenerator,
};

/** A clock that always returns `at`. For tests. */
export function fixedClock(at: Timestamp): Clock {
  return { now: () => at };
}

/** Yields `${prefix}-1`, `${prefix}-2`, ... with a counter per instance. For tests. */
export function sequentialIdGenerator(prefix = "id"): IdGenerator {
  let n = 0;
  return {
    generate: () => {
      n += 1;
      return `${prefix}-${n}`;
    },
  };
}
