import {
  asCategoryId,
  asLocationId,
  asTagId,
  type Item,
  ItemSchema,
  type Loan,
  LoanSchema,
} from "@entities-models/models";
import { describe, expect, it } from "vitest";
import {
  activeLoans,
  expired,
  expiringWithin,
  filterItems,
  groupBy,
  groupByCategory,
  groupByLocation,
  groupByStatus,
  lowStock,
  overdueLoans,
  searchItems,
  sortItems,
  totalQuantity,
} from "./query.js";

const T0 = "2026-01-01T00:00:00.000Z";

function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const v of Object.values(value)) deepFreeze(v);
  }
  return value;
}

function item(id: string, fields: Record<string, unknown> = {}): Item {
  return deepFreeze(
    ItemSchema.parse({
      id,
      name: `Item ${id}`,
      tagIds: [],
      quantity: 1,
      status: "active",
      createdAt: T0,
      updatedAt: T0,
      ...fields,
    }),
  );
}

function loan(id: string, fields: Record<string, unknown> = {}): Loan {
  return deepFreeze(
    LoanSchema.parse({
      id,
      itemId: "item",
      borrower: "Alice",
      lentAt: T0,
      ...fields,
    }),
  );
}

const ids = (xs: readonly { readonly id: string }[]) => xs.map((x) => x.id);

const catA = asCategoryId("cat-a");
const catB = asCategoryId("cat-b");
const locA = asLocationId("loc-a");
const locB = asLocationId("loc-b");
const tagX = asTagId("tag-x");
const tagY = asTagId("tag-y");
const tagZ = asTagId("tag-z");

describe("filterItems", () => {
  const items = deepFreeze([
    item("a", {
      status: "active",
      categoryId: catA,
      locationId: locA,
      tagIds: [tagX, tagY],
      quantity: 0,
      expiresAt: "2026-02-01",
      name: "Milk",
    }),
    item("b", {
      status: "lent",
      categoryId: catB,
      locationId: locB,
      tagIds: [tagX],
      quantity: 5,
      name: "Drill",
    }),
    item("c", {
      status: "archived",
      tagIds: [tagZ],
      quantity: 10,
      name: "Old milk carton",
    }),
    item("d", { status: "active", quantity: 2.5, name: "Rice" }),
  ]);

  it("returns all items (as a new array) for an empty filter", () => {
    const result = filterItems(items, {});
    expect(ids(result)).toEqual(["a", "b", "c", "d"]);
    expect(result).not.toBe(items);
  });

  it("filters by a single status or a list of statuses", () => {
    expect(ids(filterItems(items, { status: "active" }))).toEqual(["a", "d"]);
    expect(ids(filterItems(items, { status: ["lent", "archived"] }))).toEqual([
      "b",
      "c",
    ]);
  });

  it("ignores empty-array criteria", () => {
    expect(
      ids(
        filterItems(items, {
          status: [],
          categoryIds: [],
          locationIds: [],
          tagIds: [],
          anyTagIds: [],
        }),
      ),
    ).toEqual(["a", "b", "c", "d"]);
  });

  it("filters by categoryIds with exact membership (no category never matches)", () => {
    expect(ids(filterItems(items, { categoryIds: [catA] }))).toEqual(["a"]);
    expect(ids(filterItems(items, { categoryIds: [catB, catA] }))).toEqual([
      "a",
      "b",
    ]);
  });

  it("filters by locationIds", () => {
    expect(ids(filterItems(items, { locationIds: [locB] }))).toEqual(["b"]);
  });

  it("tagIds requires ALL tags", () => {
    expect(ids(filterItems(items, { tagIds: [tagX] }))).toEqual(["a", "b"]);
    expect(ids(filterItems(items, { tagIds: [tagX, tagY] }))).toEqual(["a"]);
    expect(ids(filterItems(items, { tagIds: [tagX, tagZ] }))).toEqual([]);
  });

  it("anyTagIds requires AT LEAST ONE tag", () => {
    expect(ids(filterItems(items, { anyTagIds: [tagY, tagZ] }))).toEqual([
      "a",
      "c",
    ]);
  });

  it("minQuantity and maxQuantity are inclusive", () => {
    expect(ids(filterItems(items, { minQuantity: 2.5 }))).toEqual([
      "b",
      "c",
      "d",
    ]);
    expect(ids(filterItems(items, { maxQuantity: 5 }))).toEqual([
      "a",
      "b",
      "d",
    ]);
    expect(ids(filterItems(items, { minQuantity: 0, maxQuantity: 0 }))).toEqual(
      ["a"],
    );
  });

  it("hasExpiry true/false", () => {
    expect(ids(filterItems(items, { hasExpiry: true }))).toEqual(["a"]);
    expect(ids(filterItems(items, { hasExpiry: false }))).toEqual([
      "b",
      "c",
      "d",
    ]);
  });

  it("text uses searchItems semantics; blank text is ignored", () => {
    expect(ids(filterItems(items, { text: "MILK" }))).toEqual(["a", "c"]);
    expect(ids(filterItems(items, { text: "   " }))).toEqual([
      "a",
      "b",
      "c",
      "d",
    ]);
  });

  it("combines criteria with AND", () => {
    expect(ids(filterItems(items, { text: "milk", status: "active" }))).toEqual(
      ["a"],
    );
    expect(
      ids(filterItems(items, { anyTagIds: [tagX, tagZ], maxQuantity: 5 })),
    ).toEqual(["a", "b"]);
    expect(
      ids(filterItems(items, { categoryIds: [catA], status: "lent" })),
    ).toEqual([]);
  });
});

describe("searchItems", () => {
  const items = deepFreeze([
    item("1", { name: "Coffee Beans", description: "Ethiopian roast" }),
    item("2", { name: "ＡＢＣ　ノート", notes: "for meetings" }),
    item("3", {
      name: "Battery",
      unit: "pcs",
      purchase: { store: "Yodobashi" },
    }),
    item("4", {
      name: "Lens",
      attributes: { brand: "Canon", focal: 50, sealed: true, extra: null },
    }),
    item("5", { name: "ﾃﾞｼﾞｶﾒ" }),
  ]);

  it("returns all items for an empty or blank query", () => {
    expect(ids(searchItems(items, ""))).toEqual(["1", "2", "3", "4", "5"]);
    expect(ids(searchItems(items, " \t\n　"))).toEqual([
      "1",
      "2",
      "3",
      "4",
      "5",
    ]);
  });

  it("is case-insensitive", () => {
    expect(ids(searchItems(items, "COFFEE"))).toEqual(["1"]);
  });

  it("requires every term (AND) and matches substrings", () => {
    expect(ids(searchItems(items, "coff ethiop"))).toEqual(["1"]);
    expect(ids(searchItems(items, "coffee battery"))).toEqual([]);
  });

  it("NFKC-normalizes both query and haystack", () => {
    // full-width letters in the item match half-width query
    expect(ids(searchItems(items, "abc"))).toEqual(["2"]);
    // full-width query matches half-width item
    expect(ids(searchItems(items, "ＣＯＦＦＥＥ"))).toEqual(["1"]);
    // half-width katakana item matches full-width katakana query
    expect(ids(searchItems(items, "デジカメ"))).toEqual(["5"]);
  });

  it("splits on the full-width space", () => {
    expect(ids(searchItems(items, "abc　ノート"))).toEqual(["2"]);
  });

  it("searches description, notes, unit and purchase.store", () => {
    expect(ids(searchItems(items, "roast"))).toEqual(["1"]);
    expect(ids(searchItems(items, "meetings"))).toEqual(["2"]);
    expect(ids(searchItems(items, "pcs"))).toEqual(["3"]);
    expect(ids(searchItems(items, "yodobashi"))).toEqual(["3"]);
  });

  it("searches string attribute values only", () => {
    expect(ids(searchItems(items, "canon"))).toEqual(["4"]);
    expect(ids(searchItems(items, "50"))).toEqual([]);
    expect(ids(searchItems(items, "true"))).toEqual([]);
    expect(ids(searchItems(items, "brand"))).toEqual([]); // keys are not searched
  });

  it("does not match a term across field boundaries", () => {
    // "Coffee Beans" + "Ethiopian roast": "beansethiopian" must not match
    expect(ids(searchItems(items, "beansethiopian"))).toEqual([]);
  });

  it("keeps the original order", () => {
    expect(ids(searchItems(items, "e"))).toEqual(["1", "2", "3", "4"]);
  });
});

describe("sortItems", () => {
  const items = deepFreeze([
    item("b", {
      name: "item 10",
      quantity: 3,
      createdAt: "2026-01-03T00:00:00.000Z",
      updatedAt: "2026-01-05T00:00:00.000Z",
      expiresAt: "2026-03-01",
    }),
    item("a", {
      name: "item 2",
      quantity: 1,
      createdAt: "2026-01-02T00:00:00.000Z",
      updatedAt: "2026-01-09T00:00:00.000Z",
    }),
    item("d", {
      name: "Apple",
      quantity: 3,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
      expiresAt: "2026-02-01",
    }),
    item("c", {
      name: "apple",
      quantity: 0.5,
      createdAt: "2026-01-04T00:00:00.000Z",
      updatedAt: "2026-01-02T00:00:00.000Z",
    }),
  ]);

  it("returns a new array and does not mutate the input", () => {
    const before = ids(items);
    const result = sortItems(items, "quantity");
    expect(result).not.toBe(items);
    expect(ids(items)).toEqual(before);
  });

  it("defaults to ascending", () => {
    expect(ids(sortItems(items, "quantity"))).toEqual(
      ids(sortItems(items, "quantity", "asc")),
    );
  });

  it("sorts by name: case-insensitive and numeric, ties by id", () => {
    // "Apple"/"apple" tie (sensitivity base) → id asc: c, d
    expect(ids(sortItems(items, "name"))).toEqual(["c", "d", "a", "b"]);
    // desc reverses the key but ties still use id ascending
    expect(ids(sortItems(items, "name", "desc"))).toEqual(["b", "a", "c", "d"]);
  });

  it("sorts by quantity, ties by id ascending in both orders", () => {
    expect(ids(sortItems(items, "quantity"))).toEqual(["c", "a", "b", "d"]);
    expect(ids(sortItems(items, "quantity", "desc"))).toEqual([
      "b",
      "d",
      "a",
      "c",
    ]);
  });

  it("sorts by createdAt and updatedAt", () => {
    expect(ids(sortItems(items, "createdAt"))).toEqual(["d", "a", "b", "c"]);
    expect(ids(sortItems(items, "createdAt", "desc"))).toEqual([
      "c",
      "b",
      "a",
      "d",
    ]);
    expect(ids(sortItems(items, "updatedAt"))).toEqual(["d", "c", "b", "a"]);
    expect(ids(sortItems(items, "updatedAt", "desc"))).toEqual([
      "a",
      "b",
      "c",
      "d",
    ]);
  });

  it("sorts by expiresAt with absent values last in both orders", () => {
    expect(ids(sortItems(items, "expiresAt"))).toEqual(["d", "b", "a", "c"]);
    expect(ids(sortItems(items, "expiresAt", "desc"))).toEqual([
      "b",
      "d",
      "a",
      "c",
    ]);
  });

  it("breaks full ties by id ascending regardless of input order", () => {
    const tied = deepFreeze([item("z"), item("m"), item("a")]);
    expect(ids(sortItems(tied, "createdAt"))).toEqual(["a", "m", "z"]);
    expect(ids(sortItems(tied, "createdAt", "desc"))).toEqual(["a", "m", "z"]);
  });

  it("returns [] for []", () => {
    expect(sortItems([], "name")).toEqual([]);
  });
});

describe("groupBy*", () => {
  const items = deepFreeze([
    item("1", { categoryId: catB, locationId: locA, status: "lent" }),
    item("2"),
    item("3", { categoryId: catA, locationId: locA }),
    item("4", { categoryId: catB, status: "lost" }),
  ]);

  it("groupBy keeps insertion order of first occurrence", () => {
    const g = groupBy(items, (i) => i.quantity > 0);
    expect([...g.keys()]).toEqual([true]);
    const byStatus = groupBy(items, (i) => i.status);
    expect([...byStatus.keys()]).toEqual(["lent", "active", "lost"]);
    expect(ids(byStatus.get("active") ?? [])).toEqual(["2", "3"]);
  });

  it("groupBy returns an empty map for []", () => {
    expect(groupBy([], (i) => i.id).size).toBe(0);
  });

  it("groupByCategory uses null for no category", () => {
    const g = groupByCategory(items);
    expect([...g.keys()]).toEqual([catB, null, catA]);
    expect(ids(g.get(catB) ?? [])).toEqual(["1", "4"]);
    expect(ids(g.get(null) ?? [])).toEqual(["2"]);
  });

  it("groupByLocation uses null for no location", () => {
    const g = groupByLocation(items);
    expect([...g.keys()]).toEqual([locA, null]);
    expect(ids(g.get(locA) ?? [])).toEqual(["1", "3"]);
    expect(ids(g.get(null) ?? [])).toEqual(["2", "4"]);
  });

  it("groupByStatus has every status key", () => {
    const g = groupByStatus(items);
    expect(Object.keys(g)).toEqual([
      "active",
      "lent",
      "lost",
      "disposed",
      "archived",
    ]);
    expect(ids(g.active)).toEqual(["2", "3"]);
    expect(ids(g.lent)).toEqual(["1"]);
    expect(ids(g.lost)).toEqual(["4"]);
    expect(g.disposed).toEqual([]);
    expect(g.archived).toEqual([]);
  });

  it("groupByStatus returns fresh arrays per call", () => {
    const g1 = groupByStatus([]);
    const g2 = groupByStatus([]);
    expect(g1.active).not.toBe(g2.active);
  });
});

describe("expiringWithin / expired", () => {
  const now = "2026-03-10T12:00:00.000Z";
  const items = deepFreeze([
    item("future", { expiresAt: "2026-03-20" }),
    item("limit", { expiresAt: "2026-03-17" }), // today + 7
    item("today", { expiresAt: "2026-03-10" }),
    item("past", { expiresAt: "2026-03-09" }),
    item("long-past", { expiresAt: "2025-12-31" }),
    item("none"),
    item("disposed", { expiresAt: "2026-03-01", status: "disposed" }),
    item("lost", { expiresAt: "2026-03-01", status: "lost" }),
    item("archived", { expiresAt: "2026-03-01", status: "archived" }),
    item("lent", { expiresAt: "2026-03-12", status: "lent" }),
  ]);

  it("expiringWithin includes the limit date and already expired items, sorted by expiresAt", () => {
    expect(ids(expiringWithin(items, 7, now))).toEqual([
      "long-past",
      "archived",
      "past",
      "today",
      "lent",
      "limit",
    ]);
  });

  it("expiringWithin(0) includes items expiring today", () => {
    expect(ids(expiringWithin(items, 0, now))).toEqual([
      "long-past",
      "archived",
      "past",
      "today",
    ]);
  });

  it("expiringWithin uses the UTC date of now", () => {
    // Late UTC evening is still 2026-03-10 in UTC.
    expect(ids(expiringWithin(items, 0, "2026-03-10T23:59:59.999Z"))).toContain(
      "today",
    );
    // Just before midnight on the 9th: "today" (03-10) is not yet within 0 days.
    expect(
      ids(expiringWithin(items, 0, "2026-03-09T23:59:59.999Z")),
    ).not.toContain("today");
  });

  it("expiringWithin crosses month/year boundaries", () => {
    const xs = deepFreeze([
      item("jan1", { expiresAt: "2027-01-01" }),
      item("jan2", { expiresAt: "2027-01-02" }),
    ]);
    expect(ids(expiringWithin(xs, 1, "2026-12-31T00:00:00.000Z"))).toEqual([
      "jan1",
    ]);
    const leap = deepFreeze([
      item("feb29", { expiresAt: "2028-02-29" }),
      item("mar1", { expiresAt: "2028-03-01" }),
    ]);
    expect(ids(expiringWithin(leap, 1, "2028-02-28T10:00:00.000Z"))).toEqual([
      "feb29",
    ]);
  });

  it("expiringWithin with negative or non-finite days", () => {
    expect(ids(expiringWithin(items, -1, now))).toEqual([
      "long-past",
      "archived",
      "past",
    ]);
    expect(expiringWithin(items, Number.NaN, now)).toEqual([]);
    expect(expiringWithin(items, Number.POSITIVE_INFINITY, now)).toEqual([]);
  });

  it("expiringWithin is stable for equal dates", () => {
    const xs = deepFreeze([
      item("y", { expiresAt: "2026-03-11" }),
      item("x", { expiresAt: "2026-03-11" }),
    ]);
    expect(ids(expiringWithin(xs, 1, now))).toEqual(["y", "x"]);
  });

  it("expired excludes today and keeps original order", () => {
    expect(ids(expired(items, now))).toEqual(["past", "long-past", "archived"]);
  });

  it("expired uses the UTC date of now", () => {
    expect(ids(expired(items, "2026-03-11T00:00:00.000Z"))).toContain("today");
    expect(ids(expired(items, "2026-03-10T23:59:59.999Z"))).not.toContain(
      "today",
    );
  });
});

describe("lowStock", () => {
  const items = deepFreeze([
    item("own-below", { quantity: 1, minQuantity: 2 }),
    item("own-equal", { quantity: 2, minQuantity: 2 }),
    item("own-above", { quantity: 3, minQuantity: 2 }),
    item("zero-zero", { quantity: 0, minQuantity: 0 }),
    item("own-overrides", { quantity: 4, minQuantity: 1 }),
    item("no-threshold", { quantity: 0 }),
    item("not-active", { quantity: 0, minQuantity: 5, status: "archived" }),
  ]);

  it("uses item.minQuantity only when no default is given", () => {
    expect(ids(lowStock(items))).toEqual([
      "own-below",
      "own-equal",
      "zero-zero",
    ]);
  });

  it("falls back to defaultThreshold, but item.minQuantity (even 0) wins", () => {
    expect(ids(lowStock(items, 5))).toEqual([
      "own-below",
      "own-equal",
      "zero-zero",
      "no-threshold",
    ]);
  });
});

describe("totalQuantity", () => {
  it("sums quantities", () => {
    expect(totalQuantity([])).toBe(0);
    expect(
      totalQuantity([
        item("a", { quantity: 1.5 }),
        item("b", { quantity: 2 }),
        item("c", { quantity: 0, status: "disposed" }),
      ]),
    ).toBe(3.5);
  });
});

describe("activeLoans / overdueLoans", () => {
  const now = "2026-03-10T12:00:00.000Z";
  const loans = deepFreeze([
    loan("open-overdue", { dueAt: "2026-03-10T11:59:59.999Z" }),
    loan("open-due-now", { dueAt: now }),
    loan("open-future", { dueAt: "2026-04-01T00:00:00.000Z" }),
    loan("open-no-due"),
    loan("returned-overdue", {
      dueAt: "2026-03-01T00:00:00.000Z",
      returnedAt: "2026-03-05T00:00:00.000Z",
    }),
  ]);

  it("activeLoans keeps loans without returnedAt", () => {
    expect(ids(activeLoans(loans))).toEqual([
      "open-overdue",
      "open-due-now",
      "open-future",
      "open-no-due",
    ]);
  });

  it("overdueLoans: active and dueAt strictly before now", () => {
    expect(ids(overdueLoans(loans, now))).toEqual(["open-overdue"]);
  });

  it("returns new arrays", () => {
    expect(activeLoans(loans)).not.toBe(loans);
    expect(overdueLoans(loans, now)).not.toBe(loans);
  });
});
