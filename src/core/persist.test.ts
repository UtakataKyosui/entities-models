import { describe, expect, expectTypeOf, it } from "vitest";
import {
  createItem,
  type DomainError,
  domainError,
  err,
  fixedClock,
  type Item,
  type OpContext,
  parseItem,
  type Result,
  sequentialIdGenerator,
} from "../models/index.js";
import { persist } from "./persist.js";

const ctx: OpContext = {
  clock: fixedClock("2026-01-01T00:00:00.000Z"),
  ids: sequentialIdGenerator("t"),
};

function makeItem(): Result<Item> {
  return createItem({ name: "Milk", quantity: 2, unit: "pack" }, ctx);
}

describe("persist", () => {
  it("calls send with the success value and returns ok(response)", async () => {
    const created = makeItem();
    const sent: Item[] = [];
    const r = await persist(created, async (item) => {
      sent.push(item);
      return { id: item.id, saved: true };
    });
    expect(created.ok && sent).toEqual([created.ok && created.value]);
    expect(r).toEqual({
      ok: true,
      value: { id: created.ok && created.value.id, saved: true },
    });
    expectTypeOf(r).toEqualTypeOf<Result<{ id: Item["id"]; saved: boolean }>>();
  });

  it("accepts a synchronous send", async () => {
    const r = await persist(makeItem(), (item) => item.name.length);
    expect(r).toEqual({ ok: true, value: 4 });
  });

  it("returns a failure unchanged without calling send", async () => {
    const failed: Result<Item> = err(domainError("NOT_FOUND", "missing"));
    let called = 0;
    const r = await persist(failed, () => {
      called++;
      return "never";
    });
    expect(r).toBe(failed);
    expect(called).toBe(0);
  });

  it("turns a rejection into SEND_FAILED with the cause", async () => {
    const cause = new Error("Network Error");
    const r = await persist(makeItem(), () => Promise.reject(cause));
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.error.code).toBe("SEND_FAILED");
      expect(r.error.message).toBe("send failed: Network Error");
      expect(r.error.details?.cause).toBe(cause);
    }
  });

  it("turns a synchronous throw into SEND_FAILED with the cause", async () => {
    const cause = new TypeError("bad url");
    const r = await persist(makeItem(), () => {
      throw cause;
    });
    expect(!r.ok && r.error.code).toBe("SEND_FAILED");
    if (!r.ok) expect(r.error.details?.cause).toBe(cause);
  });

  it("validates the response with options.parse", async () => {
    const created = makeItem();
    // Simulates a JSON round trip through an API.
    const r = await persist(
      created,
      async (item) => JSON.parse(JSON.stringify(item)) as unknown,
      { parse: parseItem },
    );
    expectTypeOf(r).toEqualTypeOf<Result<Item>>();
    expect(r).toEqual(created);
  });

  it("returns VALIDATION_FAILED for an invalid response", async () => {
    const r = await persist(makeItem(), async () => ({ unexpected: true }), {
      parse: parseItem,
    });
    expect(!r.ok && r.error.code).toBe("VALIDATION_FAILED");
    if (!r.ok) expect(r.error.details?.issues).toBeDefined();
  });

  it("does not call parse when send fails", async () => {
    let parsed = 0;
    const r = await persist(makeItem(), () => Promise.reject("down"), {
      parse: (x) => {
        parsed++;
        return parseItem(x);
      },
    });
    expect(!r.ok && r.error.code).toBe("SEND_FAILED");
    expect(parsed).toBe(0);
  });

  it("keeps a custom error type of the input result", async () => {
    const failed = (): Result<number, "custom"> => err("custom");
    const r = await persist(failed(), (n) => n + 1);
    expectTypeOf(r).toEqualTypeOf<Result<number, "custom" | DomainError>>();
    expect(r).toEqual(err("custom"));
  });
});
