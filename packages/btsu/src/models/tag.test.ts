import { describe, expect, it } from "vitest";
import { fixedClock, sequentialIdGenerator } from "./deps.js";
import { createTag, type Tag, TagSchema, updateTag } from "./tag.js";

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

describe("updateTag", () => {
  const T1 = "2026-02-01T00:00:00.000Z";
  const base: Tag = TagSchema.parse({
    ...valid,
    name: "防災用品",
    color: "#112233",
  });
  const ctxAt = (at: string) => ({
    clock: fixedClock(at),
    ids: sequentialIdGenerator("tag"),
  });
  const countingCtx = () => {
    const calls = { now: 0, ids: 0 };
    return {
      calls,
      ctx: {
        clock: {
          now: () => {
            calls.now += 1;
            return T1;
          },
        },
        ids: {
          generate: () => {
            calls.ids += 1;
            return "t";
          },
        },
      },
    };
  };

  it("renames the tag, keeping id, createdAt and color", () => {
    expect(updateTag(base, { name: " 非常用 " }, ctxAt(T1))).toEqual({
      ok: true,
      value: { ...base, name: "非常用", updatedAt: T1 },
    });
  });
  it("recolors the tag, keeping the name", () => {
    expect(updateTag(base, { color: "#AABBCC" }, ctxAt(T1))).toEqual({
      ok: true,
      value: { ...base, color: "#AABBCC", updatedAt: T1 },
    });
  });
  it("updates name and color together", () => {
    const r = updateTag(base, { name: "非常用", color: "#ff8800" }, ctxAt(T1));
    expect(r).toEqual({
      ok: true,
      value: { ...base, name: "非常用", color: "#ff8800", updatedAt: T1 },
    });
  });
  it("removes the color with null (key omitted)", () => {
    const r = updateTag(base, { color: null }, ctxAt(T1));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(Object.hasOwn(r.value, "color")).toBe(false);
    expect(r.value).toEqual({ ...base, color: undefined, updatedAt: T1 });
  });
  it("adds a color to a tag that had none", () => {
    const plain = TagSchema.parse(valid);
    const r = updateTag(plain, { color: "#ff8800" }, ctxAt(T1));
    expect(r).toMatchObject({ ok: true, value: { color: "#ff8800" } });
  });
  it("keeps fields whose patch value is undefined", () => {
    const r = updateTag(base, { name: undefined, color: undefined }, ctxAt(T1));
    expect(r).toEqual({ ok: true, value: { ...base, updatedAt: T1 } });
  });
  it("calls the clock once and never ids on success", () => {
    const { ctx, calls } = countingCtx();
    expect(updateTag(base, { name: "x" }, ctx).ok).toBe(true);
    expect(calls).toEqual({ now: 1, ids: 0 });
  });
  it.each([
    ["empty name", { name: "" }],
    ["blank name", { name: "  " }],
    ["name > 50", { name: "a".repeat(51) }],
    ["named color", { color: "red" }],
    ["short color", { color: "#fff" }],
    ["empty color", { color: "" }],
  ])(
    "returns VALIDATION_FAILED for %s without calling the clock or changing the tag",
    (_, patch) => {
      const snapshot = structuredClone(base);
      const { ctx, calls } = countingCtx();
      const r = updateTag(base, patch, ctx);
      expect(r.ok ? null : r.error.code).toBe("VALIDATION_FAILED");
      expect(calls).toEqual({ now: 0, ids: 0 });
      expect(base).toEqual(snapshot);
    },
  );
  it("returns VALIDATION_FAILED when the injected clock value is invalid", () => {
    const r = updateTag(base, { name: "x" }, ctxAt("not-a-timestamp"));
    expect(r.ok ? null : r.error.code).toBe("VALIDATION_FAILED");
  });
  it("does not mutate the tag", () => {
    const snapshot = structuredClone(base);
    updateTag(base, { name: "x", color: null }, ctxAt(T1));
    expect(base).toEqual(snapshot);
  });
});
