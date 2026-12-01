import { describe, expect, it } from "vitest";
import { CategorySchema, createCategory } from "./category.js";
import { fixedClock, type OpContext, sequentialIdGenerator } from "./deps.js";
import { asCategoryId } from "./ids.js";

const T = "2026-01-01T00:00:00.000Z";
const ctx = (): OpContext => ({
  clock: fixedClock(T),
  ids: sequentialIdGenerator(),
});
const valid = { id: "c1", name: "Food", createdAt: T, updatedAt: T };

describe("CategorySchema", () => {
  it("accepts a minimal category and a full one", () => {
    expect(CategorySchema.parse(valid)).toEqual(valid);
    const full = { ...valid, parentId: "c0", description: "things to eat" };
    expect(CategorySchema.parse(full)).toEqual(full);
  });
  it("trims the name and strips unknown keys", () => {
    expect(CategorySchema.parse({ ...valid, name: "  Food ", x: 1 })).toEqual(
      valid,
    );
  });
  it.each([
    ["blank name", { ...valid, name: "   " }],
    ["long name", { ...valid, name: "a".repeat(201) }],
    ["empty parentId", { ...valid, parentId: "" }],
    ["explicit undefined parentId", { ...valid, parentId: undefined }],
    ["long description", { ...valid, description: "a".repeat(2001) }],
    ["bad createdAt", { ...valid, createdAt: "2026-01-01" }],
    ["missing updatedAt", { id: "c1", name: "Food", createdAt: T }],
  ])("rejects %s", (_, input) => {
    expect(CategorySchema.safeParse(input).success).toBe(false);
  });
});

describe("createCategory", () => {
  it("uses injected id and time", () => {
    const r = createCategory(
      { name: " Food ", parentId: asCategoryId("root") },
      ctx(),
    );
    expect(r).toEqual({
      ok: true,
      value: {
        id: "id-1",
        name: "Food",
        parentId: "root",
        createdAt: T,
        updatedAt: T,
      },
    });
  });
  it("omits absent optional keys", () => {
    const r = createCategory({ name: "Food" }, ctx());
    if (!r.ok) throw new Error("expected ok");
    expect(Object.keys(r.value).sort()).toEqual(
      ["createdAt", "id", "name", "updatedAt"].sort(),
    );
  });
  it("treats explicit undefined optional keys as absent", () => {
    const r = createCategory(
      { name: "Food", parentId: undefined, description: undefined },
      ctx(),
    );
    if (!r.ok) throw new Error("expected ok");
    expect(Object.keys(r.value).sort()).toEqual(
      ["createdAt", "id", "name", "updatedAt"].sort(),
    );
  });
  it("returns VALIDATION_FAILED for invalid input without calling clock or ids", () => {
    const calls = { now: 0, ids: 0 };
    const counting: OpContext = {
      clock: {
        now: () => {
          calls.now += 1;
          return T;
        },
      },
      ids: {
        generate: () => {
          calls.ids += 1;
          return "c";
        },
      },
    };
    const r = createCategory({ name: "" }, counting);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe("VALIDATION_FAILED");
    expect(calls).toEqual({ now: 0, ids: 0 });
  });
});
