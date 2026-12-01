import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  parseCategory,
  parseItem,
  parseLoan,
  parseLocation,
  parseStockMovement,
  parseTag,
  parseWith,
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
    expect(issues[0]?.path).toEqual(["a"]);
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
