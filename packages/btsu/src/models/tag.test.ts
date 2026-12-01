import { describe, expect, it } from "vitest";
import { fixedClock, sequentialIdGenerator } from "./deps.js";
import { createTag, TagSchema } from "./tag.js";

const T = "2026-01-01T00:00:00.000Z";
const valid = { id: "t1", name: "fragile", createdAt: T, updatedAt: T };

describe("TagSchema", () => {
  it("accepts with and without color", () => {
    expect(TagSchema.parse(valid)).toEqual(valid);
    expect(TagSchema.parse({ ...valid, color: "#A0b1C2" }).color).toBe(
      "#A0b1C2",
    );
  });
  it.each([
    ["blank name", { ...valid, name: " " }],
    ["name > 50", { ...valid, name: "a".repeat(51) }],
    ["short color", { ...valid, color: "#fff" }],
    ["color without #", { ...valid, color: "ffffff" }],
    ["non-hex color", { ...valid, color: "#gggggg" }],
    ["undefined color", { ...valid, color: undefined }],
  ])("rejects %s", (_, input) => {
    expect(TagSchema.safeParse(input).success).toBe(false);
  });
});

describe("createTag", () => {
  it("uses injected id and time", () => {
    const r = createTag(
      { name: "fragile", color: "#ff0000" },
      { clock: fixedClock(T), ids: sequentialIdGenerator("tag") },
    );
    expect(r).toEqual({
      ok: true,
      value: {
        id: "tag-1",
        name: "fragile",
        color: "#ff0000",
        createdAt: T,
        updatedAt: T,
      },
    });
  });
  it("returns VALIDATION_FAILED for a bad color without calling clock or ids", () => {
    const calls = { now: 0, ids: 0 };
    const r = createTag(
      { name: "x", color: "red" },
      {
        clock: {
          now: () => {
            calls.now += 1;
            return T;
          },
        },
        ids: {
          generate: () => {
            calls.ids += 1;
            return "t";
          },
        },
      },
    );
    expect(r.ok ? null : r.error.code).toBe("VALIDATION_FAILED");
    expect(calls).toEqual({ now: 0, ids: 0 });
  });
  it("treats color: undefined as absent", () => {
    const r = createTag(
      { name: "fragile", color: undefined },
      { clock: fixedClock(T), ids: sequentialIdGenerator("tag") },
    );
    expect(r).toEqual({
      ok: true,
      value: { id: "tag-1", name: "fragile", createdAt: T, updatedAt: T },
    });
  });
});
