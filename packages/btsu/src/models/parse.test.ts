import type { Result } from "@utakatakyosui/utils-core";
import * as v from "valibot";
import { describe, expect, expectTypeOf, it } from "vitest";
import { z } from "zod";
import {
  parseCategory,
  parseItem,
  parseLoan,
  parseLocation,
  parseStockMovement,
  parseTag,
  parseWith,
  parseWithAsync,
} from "./parse.js";

const T = "2026-01-01T00:00:00.000Z";

describe("parseWith", () => {
  it("returns ok with the parsed (transformed) value", () => {
    expect(parseWith(z.string().trim(), " a ")).toEqual({
      ok: true,
      value: "a",
    });
  });
  it("returns VALIDATION_FAILED with a message and the zod issues", () => {
    const r = parseWith(z.object({ a: z.string() }), {});
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error.code).toBe("VALIDATION_FAILED");
    expect(r.error.message).toContain("a");
    const issues = r.error.details?.issues as { path: unknown[] }[];
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ code: "invalid_type", path: ["a"] });
  });

  it("infers and returns the transformed Valibot output", () => {
    const schema = v.pipe(v.string(), v.trim(), v.transform(Number));
    const r = parseWith(schema, " 42 ");
    expectTypeOf(r).toEqualTypeOf<Result<number>>();
    expect(r).toEqual({ ok: true, value: 42 });
  });

  it("preserves Valibot issues and formats their paths", () => {
    const schema = v.object({ name: v.string("Expected a name") });
    expect(parseWith(schema, { name: 1 })).toMatchObject({
      ok: false,
      error: {
        code: "VALIDATION_FAILED",
        message: "✖ Expected a name\n  → at name",
        details: {
          issues: [{ message: "Expected a name", path: [{ key: "name" }] }],
        },
      },
    });
  });

  it("directs callers to parseWithAsync when a validator returns a promise", () => {
    expect(parseWith(v.pipeAsync(v.string()), "42")).toMatchObject({
      ok: false,
      error: {
        code: "VALIDATION_FAILED",
        message: expect.stringContaining("parseWithAsync"),
      },
    });
  });
});

describe("parseWithAsync", () => {
  it("supports async Valibot validation with inferred output", async () => {
    const schema = v.pipeAsync(
      v.string(),
      v.transformAsync(async (s) => Number(s)),
    );
    const r = await parseWithAsync(schema, "42");
    expectTypeOf(r).toEqualTypeOf<Result<number>>();
    expect(r).toEqual({ ok: true, value: 42 });
    await expect(parseWithAsync(schema, null)).resolves.toMatchObject({
      ok: false,
      error: {
        code: "VALIDATION_FAILED",
        details: { issues: expect.any(Array) },
      },
    });
  });

  it("supports async Zod transformations", async () => {
    const schema = z.string().transform(async (input) => Number(input));
    const r = await parseWithAsync(schema, "42");
    expectTypeOf(r).toEqualTypeOf<Result<number>>();
    expect(r).toEqual({ ok: true, value: 42 });
  });
});

describe("parseItem", () => {
  it("still reads stored items that are lent without a loan", () => {
    const r = parseItem({
      id: "i1",
      name: "カメラ",
      tagIds: [],
      quantity: 1,
      status: "lent",
      createdAt: T,
      updatedAt: T,
    });
    expect(r).toMatchObject({ ok: true, value: { status: "lent" } });
  });
});

describe("parseX helpers", () => {
  const cases = [
    [
      "parseItem",
      parseItem,
      {
        id: "i1",
        name: "Pen",
        tagIds: [],
        quantity: 1,
        status: "active",
        createdAt: T,
        updatedAt: T,
      },
    ],
    [
      "parseCategory",
      parseCategory,
      { id: "c", name: "C", createdAt: T, updatedAt: T },
    ],
    [
      "parseLocation",
      parseLocation,
      { id: "l", name: "L", createdAt: T, updatedAt: T },
    ],
    ["parseTag", parseTag, { id: "t", name: "T", createdAt: T, updatedAt: T }],
    [
      "parseLoan",
      parseLoan,
      { id: "l", itemId: "i", borrower: "B", lentAt: T },
    ],
    [
      "parseStockMovement",
      parseStockMovement,
      { id: "m", itemId: "i", at: T, type: "moved" },
    ],
  ] as const;
  it.each(cases)("%s accepts valid input", (_, parse, input) => {
    expect(parse(input)).toEqual({ ok: true, value: input });
  });
  it.each(cases)("%s rejects invalid input", (_, parse) => {
    const r = parse({ id: "" });
    expect(r.ok ? null : r.error.code).toBe("VALIDATION_FAILED");
    expect(parse(null).ok).toBe(false);
  });
});
