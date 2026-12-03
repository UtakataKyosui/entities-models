import { describe, expect, expectTypeOf, it } from "vitest";
import { fixedClock, type OpContext, sequentialIdGenerator } from "./deps.js";
import {
  asCategoryId,
  asLocationId,
  asTagId,
  type CategoryId,
  type ItemId,
} from "./ids.js";
import {
  createItem,
  ITEM_STATUSES,
  type Item,
  ItemSchema,
  ItemStatusSchema,
  PurchaseInfoSchema,
  updateItem,
} from "./item.js";

const T0 = "2026-01-01T00:00:00.000Z";
const T1 = "2026-01-02T00:00:00.000Z";
const ctxAt = (at: string): OpContext => ({
  clock: fixedClock(at),
  ids: sequentialIdGenerator(),
});
const valid = {
  id: "i1",
  name: "Pen",
  tagIds: [],
  quantity: 1,
  status: "active",
  createdAt: T0,
  updatedAt: T0,
};

function unwrap<T>(r: { ok: true; value: T } | { ok: false; error: unknown }) {
  if (!r.ok) throw new Error(`expected ok: ${JSON.stringify(r.error)}`);
  return r.value;
}

describe("ItemStatusSchema", () => {
  it("lists the five statuses in order", () => {
    expect(ITEM_STATUSES).toEqual([
      "active",
      "lent",
      "lost",
      "disposed",
      "archived",
    ]);
    for (const s of ITEM_STATUSES) expect(ItemStatusSchema.parse(s)).toBe(s);
    expect(ItemStatusSchema.safeParse("sold").success).toBe(false);
  });
});

describe("PurchaseInfoSchema", () => {
  it("accepts empty and full purchase info", () => {
    expect(PurchaseInfoSchema.parse({})).toEqual({});
    const full = {
      date: "2026-01-01",
      price: { amount: 1500, currency: "JPY" },
      store: "Shop",
    };
    expect(PurchaseInfoSchema.parse(full)).toEqual(full);
  });
  it.each([
    { date: "2026/01/01" },
    { price: { amount: -1, currency: "JPY" } },
    { store: "" },
    { store: "a".repeat(201) },
  ])("rejects %o", (p) => {
    expect(PurchaseInfoSchema.safeParse(p).success).toBe(false);
  });
});

describe("ItemSchema", () => {
  it("accepts a minimal item", () => {
    expect(ItemSchema.parse(valid)).toEqual(valid);
  });
  it("accepts a full item", () => {
    const full = {
      ...valid,
      description: "blue",
      categoryId: "c1",
      locationId: "l1",
      tagIds: ["t1", "t2"],
      quantity: 0.5,
      unit: "pcs",
      minQuantity: 0,
      status: "archived",
      purchase: { date: "2025-12-31" },
      expiresAt: "2027-01-01",
      notes: "n",
      attributes: { brand: "X", count: 2, ok: true, none: null },
    };
    expect(ItemSchema.parse(full)).toEqual(full);
  });
  it.each([
    ["blank name", { ...valid, name: " " }],
    ["negative quantity", { ...valid, quantity: -1 }],
    ["infinite quantity", { ...valid, quantity: Number.POSITIVE_INFINITY }],
    ["NaN quantity", { ...valid, quantity: Number.NaN }],
    ["negative minQuantity", { ...valid, minQuantity: -0.1 }],
    ["duplicate tagIds", { ...valid, tagIds: ["t1", "t1"] }],
    ["missing tagIds", { ...valid, tagIds: undefined }],
    ["empty unit", { ...valid, unit: "" }],
    ["long unit", { ...valid, unit: "a".repeat(21) }],
    ["unknown status", { ...valid, status: "sold" }],
    ["datetime expiresAt", { ...valid, expiresAt: T0 }],
    ["undefined optional", { ...valid, notes: undefined }],
    ["long notes", { ...valid, notes: "a".repeat(2001) }],
  ])("rejects %s", (_, input) => {
    expect(ItemSchema.safeParse(input).success).toBe(false);
  });
  it("infers exact-optional, readonly types", () => {
    expectTypeOf<Item["id"]>().toEqualTypeOf<ItemId>();
    expectTypeOf<Pick<Item, "categoryId">>().toEqualTypeOf<{
      readonly categoryId?: CategoryId;
    }>();
  });
});

/** A context that counts clock/id calls, like the core stock tests. */
function countingCtx(at = T0) {
  const calls = { now: 0, ids: 0 };
  const ctx: OpContext = {
    clock: {
      now: () => {
        calls.now += 1;
        return at;
      },
    },
    ids: {
      generate: () => {
        calls.ids += 1;
        return `id-${calls.ids}`;
      },
    },
  };
  return { ctx, calls };
}

describe("createItem", () => {
  it("treats an explicit undefined as absent (falls back to the default)", () => {
    const item = unwrap(
      createItem(
        {
          name: "Pen",
          quantity: undefined,
          status: undefined,
          tagIds: undefined,
          notes: undefined,
          categoryId: undefined,
        },
        ctxAt(T0),
      ),
    );
    expect(item).toEqual(unwrap(createItem({ name: "Pen" }, ctxAt(T0))));
    expect(item.quantity).toBe(1);
    expect(Object.hasOwn(item, "notes")).toBe(false);
    expect(Object.hasOwn(item, "categoryId")).toBe(false);
  });
  it.each([
    { name: "" },
    { name: "Pen", quantity: -1 },
    { name: "Pen", tagIds: [asTagId("a"), asTagId("a")] },
  ])("does not call clock or ids when the input is invalid: %o", (input) => {
    const { ctx, calls } = countingCtx();
    const r = createItem(input, ctx);
    expect(r.ok ? null : r.error.code).toBe("VALIDATION_FAILED");
    expect(calls).toEqual({ now: 0, ids: 0 });
  });
  it("rejects status lent without calling the clock or ids", () => {
    const { ctx, calls } = countingCtx();
    // Bypass the compile-time guard, as untyped callers (JSON, JS) can.
    const input = { name: "カメラ", status: "lent" } as unknown as Parameters<
      typeof createItem
    >[0];
    const r = createItem(input, ctx);
    expect(r).toMatchObject({
      ok: false,
      error: {
        code: "VALIDATION_FAILED",
        details: { issues: [{ path: ["status"] }] },
      },
    });
    expect(calls).toEqual({ now: 0, ids: 0 });
  });
  it.each(["active", "lost", "disposed", "archived"] as const)(
    "still accepts status %s",
    (status) => {
      expect(
        unwrap(createItem({ name: "Pen", status }, ctxAt(T0))).status,
      ).toBe(status);
    },
  );
  it("returns VALIDATION_FAILED when the injected clock value is invalid", () => {
    const { ctx, calls } = countingCtx("not-a-timestamp");
    const r = createItem({ name: "Pen" }, ctx);
    expect(r.ok ? null : r.error.code).toBe("VALIDATION_FAILED");
    expect(calls).toEqual({ now: 1, ids: 1 });
  });
  it("applies defaults and uses injected id and time", () => {
    const item = unwrap(createItem({ name: " Pen " }, ctxAt(T0)));
    expect(item).toEqual({
      id: "id-1",
      name: "Pen",
      tagIds: [],
      quantity: 1,
      status: "active",
      createdAt: T0,
      updatedAt: T0,
    });
  });
  it("calls now() once and generate() once", () => {
    let nows = 0;
    let gens = 0;
    const item = unwrap(
      createItem(
        { name: "Pen" },
        {
          clock: { now: () => `2026-01-01T00:00:0${nows++}.000Z` },
          ids: { generate: () => `x${gens++}` },
        },
      ),
    );
    expect(nows).toBe(1);
    expect(gens).toBe(1);
    expect(item.createdAt).toBe(item.updatedAt);
  });
  it("keeps given optional fields and overrides defaults", () => {
    const item = unwrap(
      createItem(
        {
          name: "Milk",
          quantity: 0.5,
          unit: "l",
          status: "archived",
          tagIds: [asTagId("t1")],
          categoryId: asCategoryId("c1"),
          locationId: asLocationId("l1"),
          expiresAt: "2026-01-10",
        },
        ctxAt(T0),
      ),
    );
    expect(item).toMatchObject({
      quantity: 0.5,
      unit: "l",
      status: "archived",
      tagIds: ["t1"],
      categoryId: "c1",
      locationId: "l1",
      expiresAt: "2026-01-10",
    });
  });
  it.each([
    { name: "" },
    { name: "Pen", quantity: -1 },
    { name: "Pen", tagIds: [asTagId("a"), asTagId("a")] },
  ])("returns VALIDATION_FAILED for %o", (input) => {
    const r = createItem(input, ctxAt(T0));
    expect(r.ok ? null : r.error.code).toBe("VALIDATION_FAILED");
  });
  it("does not mutate its input", () => {
    const input = Object.freeze({ name: "Pen", tagIds: Object.freeze([]) });
    expect(createItem(input, ctxAt(T0)).ok).toBe(true);
    expect(input).toEqual({ name: "Pen", tagIds: [] });
  });
});

describe("updateItem", () => {
  const base = unwrap(
    createItem(
      {
        name: "Pen",
        description: "blue",
        categoryId: asCategoryId("c1"),
        locationId: asLocationId("l1"),
        unit: "pcs",
        notes: "n",
      },
      ctxAt(T0),
    ),
  );

  it("sets values, bumps updatedAt and keeps id/createdAt", () => {
    const next = unwrap(
      updateItem(
        base,
        { name: " Red pen ", tagIds: [asTagId("t")] },
        ctxAt(T1),
      ),
    );
    expect(next).toEqual({
      ...base,
      name: "Red pen",
      tagIds: ["t"],
      updatedAt: T1,
    });
    expect(next.id).toBe(base.id);
    expect(next.createdAt).toBe(T0);
  });
  it("keeps keys absent from the patch", () => {
    const next = unwrap(updateItem(base, {}, ctxAt(T1)));
    expect(next).toEqual({ ...base, updatedAt: T1 });
  });
  it("removes keys set to null (key omitted, not undefined)", () => {
    const next = unwrap(
      updateItem(
        base,
        { description: null, categoryId: null, unit: null, notes: null },
        ctxAt(T1),
      ),
    );
    for (const k of ["description", "categoryId", "unit", "notes"]) {
      expect(Object.hasOwn(next, k)).toBe(false);
    }
    expect(next.locationId).toBe("l1");
  });
  it("null on an absent key is a no-op", () => {
    const next = unwrap(updateItem(base, { expiresAt: null }, ctxAt(T1)));
    expect(Object.hasOwn(next, "expiresAt")).toBe(false);
  });
  it("ignores keys outside ItemPatch (quantity, status, locationId)", () => {
    const patch = { quantity: 99, status: "lost", locationId: null };
    const next = unwrap(updateItem(base, patch as never, ctxAt(T1)));
    expect(next.quantity).toBe(1);
    expect(next.status).toBe("active");
    expect(next.locationId).toBe("l1");
  });
  it("returns VALIDATION_FAILED for invalid values", () => {
    const r = updateItem(base, { name: "  " }, ctxAt(T1));
    expect(r.ok ? null : r.error.code).toBe("VALIDATION_FAILED");
  });
  it("does not call the clock when the patch is invalid", () => {
    const { ctx, calls } = countingCtx(T1);
    const r = updateItem(base, { tagIds: [asTagId("a"), asTagId("a")] }, ctx);
    expect(r.ok ? null : r.error.code).toBe("VALIDATION_FAILED");
    expect(calls).toEqual({ now: 0, ids: 0 });
  });
  it("calls the clock once and never ids on success", () => {
    const { ctx, calls } = countingCtx(T1);
    expect(updateItem(base, { name: "X" }, ctx).ok).toBe(true);
    expect(calls).toEqual({ now: 1, ids: 0 });
  });
  it("keeps fields whose patch value is undefined", () => {
    const next = unwrap(
      updateItem(base, { name: undefined, notes: undefined }, ctxAt(T1)),
    );
    expect(next).toEqual({ ...base, updatedAt: T1 });
  });
  it("does not mutate the item", () => {
    const snapshot = structuredClone(base);
    updateItem(base, { description: null, name: "X" }, ctxAt(T1));
    expect(base).toEqual(snapshot);
  });
});
