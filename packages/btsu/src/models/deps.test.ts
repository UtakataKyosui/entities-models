import { describe, expect, it } from "vitest";
import { TimestampSchema } from "./common.js";
import {
  defaultContext,
  fixedClock,
  randomIdGenerator,
  sequentialIdGenerator,
  systemClock,
} from "./deps.js";

describe("systemClock", () => {
  it("returns a valid Timestamp", () => {
    expect(TimestampSchema.safeParse(systemClock.now()).success).toBe(true);
  });
});

describe("randomIdGenerator", () => {
  it("returns unique non-empty ids", () => {
    const a = randomIdGenerator.generate();
    const b = randomIdGenerator.generate();
    expect(a.length).toBeGreaterThan(0);
    expect(a).not.toBe(b);
  });
});

describe("defaultContext", () => {
  it("uses the system clock and random ids", () => {
    expect(defaultContext.clock).toBe(systemClock);
    expect(defaultContext.ids).toBe(randomIdGenerator);
  });
});

describe("fixedClock", () => {
  it("always returns the given timestamp", () => {
    const c = fixedClock("2026-01-01T00:00:00.000Z");
    expect(c.now()).toBe("2026-01-01T00:00:00.000Z");
    expect(c.now()).toBe("2026-01-01T00:00:00.000Z");
  });
});

describe("sequentialIdGenerator", () => {
  it("counts from 1 with the default prefix", () => {
    const g = sequentialIdGenerator();
    expect([g.generate(), g.generate(), g.generate()]).toEqual([
      "id-1",
      "id-2",
      "id-3",
    ]);
  });
  it("uses a custom prefix and an independent counter per instance", () => {
    const a = sequentialIdGenerator("item");
    const b = sequentialIdGenerator("item");
    expect(a.generate()).toBe("item-1");
    expect(a.generate()).toBe("item-2");
    expect(b.generate()).toBe("item-1");
  });
});
