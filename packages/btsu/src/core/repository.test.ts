import { describe, expect, it, vi } from "vitest";
import {
  asItemId,
  asLoanId,
  asLocationId,
  asMovementId,
  createCategory,
  createItem,
  createLocation,
  createTag,
  fixedClock,
  type Item,
  type ItemId,
  type Loan,
  LoanSchema,
  type MovementId,
  type OpContext,
  type StockMovement,
  StockMovementSchema,
  sequentialIdGenerator,
} from "../models/index.js";
import {
  commitChange,
  createInMemoryRepository,
  createInMemoryStore,
  getOrError,
  historyOf,
  type InventoryStore,
} from "./repository.js";

const T0 = "2026-01-01T00:00:00.000Z";

function ctx(prefix = "id"): OpContext {
  return { clock: fixedClock(T0), ids: sequentialIdGenerator(prefix) };
}

function makeItem(name: string, c: OpContext = ctx()): Item {
  const r = createItem({ name, quantity: 3, tagIds: [] }, c);
  if (!r.ok) throw new Error(r.error.message);
  return r.value;
}

function movement(
  id: string,
  itemId: ItemId,
  at: string,
  delta = 1,
): StockMovement {
  return StockMovementSchema.parse({
    type: "quantity_changed",
    id: asMovementId(id),
    itemId,
    at,
    cause: "adjust",
    before: 0,
    after: delta,
    delta,
  });
}

function loan(id: string, itemId: ItemId): Loan {
  return LoanSchema.parse({
    id: asLoanId(id),
    itemId,
    borrower: "Alice",
    lentAt: T0,
  });
}

describe("createInMemoryRepository", () => {
  it("returns undefined for a missing id and an empty list initially", async () => {
    const repo = createInMemoryRepository<Item, ItemId>();
    expect(await repo.get(asItemId("nope"))).toBeUndefined();
    expect(await repo.list()).toEqual([]);
  });

  it("saves and gets an entity", async () => {
    const repo = createInMemoryRepository<Item, ItemId>();
    const item = makeItem("Pen");
    await repo.save(item);
    expect(await repo.get(item.id)).toEqual(item);
  });

  it("lists in insertion order", async () => {
    const c = ctx();
    const a = makeItem("A", c);
    const b = makeItem("B", c);
    const d = makeItem("D", c);
    const repo = createInMemoryRepository<Item, ItemId>();
    await repo.save(b);
    await repo.save(a);
    await repo.save(d);
    expect((await repo.list()).map((x) => x.name)).toEqual(["B", "A", "D"]);
  });

  it("overwriting keeps the original position and replaces the value", async () => {
    const c = ctx();
    const a = makeItem("A", c);
    const b = makeItem("B", c);
    const repo = createInMemoryRepository<Item, ItemId>([a, b]);
    await repo.save({ ...a, name: "A2" });
    const list = await repo.list();
    expect(list.map((x) => x.name)).toEqual(["A2", "B"]);
    expect(list).toHaveLength(2);
  });

  it("filters list by predicate, preserving order", async () => {
    const c = ctx();
    const repo = createInMemoryRepository<Item, ItemId>([
      makeItem("apple", c),
      makeItem("banana", c),
      makeItem("avocado", c),
    ]);
    const result = await repo.list((x) => x.name.startsWith("a"));
    expect(result.map((x) => x.name)).toEqual(["apple", "avocado"]);
    expect(await repo.list(() => false)).toEqual([]);
  });

  it("seeds from initial, with duplicates overwriting in place", async () => {
    const c = ctx();
    const a = makeItem("A", c);
    const b = makeItem("B", c);
    const repo = createInMemoryRepository<Item, ItemId>([
      a,
      b,
      { ...a, name: "A-last" },
    ]);
    expect((await repo.list()).map((x) => x.name)).toEqual(["A-last", "B"]);
  });

  it("accepts any iterable as initial", async () => {
    const c = ctx();
    function* gen() {
      yield makeItem("X", c);
      yield makeItem("Y", c);
    }
    const repo = createInMemoryRepository<Item, ItemId>(gen());
    expect((await repo.list()).map((x) => x.name)).toEqual(["X", "Y"]);
  });

  it("delete returns true when removed and false otherwise", async () => {
    const item = makeItem("Pen");
    const repo = createInMemoryRepository<Item, ItemId>([item]);
    expect(await repo.delete(item.id)).toBe(true);
    expect(await repo.get(item.id)).toBeUndefined();
    expect(await repo.delete(item.id)).toBe(false);
    expect(await repo.list()).toEqual([]);
  });

  it("re-saving a deleted id appends it at the end", async () => {
    const c = ctx();
    const a = makeItem("A", c);
    const b = makeItem("B", c);
    const repo = createInMemoryRepository<Item, ItemId>([a, b]);
    await repo.delete(a.id);
    await repo.save(a);
    expect((await repo.list()).map((x) => x.name)).toEqual(["B", "A"]);
  });

  describe("clone isolation", () => {
    it("mutating a saved object does not affect the store", async () => {
      const repo = createInMemoryRepository<Item, ItemId>();
      const item = makeItem("Pen");
      const mutable = structuredClone(item) as {
        -readonly [K in keyof Item]: Item[K];
      };
      await repo.save(mutable);
      mutable.name = "Changed";
      (mutable.tagIds as unknown as string[]).push("t1");
      const stored = await repo.get(item.id);
      expect(stored?.name).toBe("Pen");
      expect(stored?.tagIds).toEqual([]);
    });

    it("mutating an object returned by get does not affect the store", async () => {
      const item = makeItem("Pen");
      const repo = createInMemoryRepository<Item, ItemId>([item]);
      const got = (await repo.get(item.id)) as { name: string };
      got.name = "Changed";
      expect((await repo.get(item.id))?.name).toBe("Pen");
    });

    it("get returns a new object each time", async () => {
      const item = makeItem("Pen");
      const repo = createInMemoryRepository<Item, ItemId>([item]);
      const a = await repo.get(item.id);
      const b = await repo.get(item.id);
      expect(a).not.toBe(b);
      expect(a).not.toBe(item);
      expect(a).toEqual(b);
    });

    it("mutating list results or the list array does not affect the store", async () => {
      const item = makeItem("Pen");
      const repo = createInMemoryRepository<Item, ItemId>([item]);
      const list = await repo.list();
      (list[0] as { name: string }).name = "Changed";
      list.push(makeItem("Extra", ctx("x")));
      const again = await repo.list();
      expect(again).toHaveLength(1);
      expect(again[0]?.name).toBe("Pen");
    });

    it("mutating the predicate argument does not affect the store", async () => {
      const item = makeItem("Pen");
      const repo = createInMemoryRepository<Item, ItemId>([item]);
      await repo.list((x) => {
        (x as { name: string }).name = "Changed";
        return true;
      });
      expect((await repo.get(item.id))?.name).toBe("Pen");
    });

    it("mutating seed objects after creation does not affect the store", async () => {
      const item = structuredClone(makeItem("Pen")) as { name: string } & Item;
      const repo = createInMemoryRepository<Item, ItemId>([item]);
      item.name = "Changed";
      expect((await repo.get(item.id))?.name).toBe("Pen");
    });
  });

  it("repositories do not share state", async () => {
    const r1 = createInMemoryRepository<Item, ItemId>();
    const r2 = createInMemoryRepository<Item, ItemId>();
    await r1.save(makeItem("Pen"));
    expect(await r2.list()).toEqual([]);
  });
});

describe("getOrError", () => {
  it("returns ok with the entity when found", async () => {
    const item = makeItem("Pen");
    const repo = createInMemoryRepository<Item, ItemId>([item]);
    const r = await getOrError(repo, item.id, "Item");
    expect(r).toEqual({ ok: true, value: item });
  });

  it("returns NOT_FOUND with entity and id details when missing", async () => {
    const repo = createInMemoryRepository<Item, ItemId>();
    const id = asItemId("missing");
    const r = await getOrError(repo, id, "Item");
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error.code).toBe("NOT_FOUND");
    expect(r.error.details).toEqual({ entity: "Item", id: "missing" });
    expect(r.error.message).toContain("missing");
  });
});

describe("createInMemoryStore", () => {
  it("creates empty repositories without a seed", async () => {
    const store = createInMemoryStore();
    expect(await store.items.list()).toEqual([]);
    expect(await store.categories.list()).toEqual([]);
    expect(await store.locations.list()).toEqual([]);
    expect(await store.tags.list()).toEqual([]);
    expect(await store.loans.list()).toEqual([]);
    expect(await store.movements.list()).toEqual([]);
  });

  it("seeds every repository", async () => {
    const c = ctx();
    const item = makeItem("Pen", c);
    const cat = createCategory({ name: "Stationery" }, c);
    const locR = createLocation({ name: "Desk" }, c);
    const tag = createTag({ name: "office" }, c);
    if (!cat.ok || !locR.ok || !tag.ok) throw new Error("fixture");
    const l = loan("loan-1", item.id);
    const m = movement("mv-1", item.id, T0);
    const store = createInMemoryStore({
      items: [item],
      categories: [cat.value],
      locations: [locR.value],
      tags: [tag.value],
      loans: [l],
      movements: [m],
    });
    expect(await store.items.list()).toEqual([item]);
    expect(await store.categories.list()).toEqual([cat.value]);
    expect(await store.locations.list()).toEqual([locR.value]);
    expect(await store.tags.list()).toEqual([tag.value]);
    expect(await store.loans.list()).toEqual([l]);
    expect(await store.movements.list()).toEqual([m]);
  });

  it("seeds only the given repositories", async () => {
    const item = makeItem("Pen");
    const store = createInMemoryStore({ items: [item] });
    expect(await store.items.list()).toEqual([item]);
    expect(await store.movements.list()).toEqual([]);
  });

  it("stores are independent between instances", async () => {
    const s1 = createInMemoryStore();
    const s2 = createInMemoryStore();
    const item = makeItem("Pen");
    await s1.items.save(item);
    await s1.movements.save(movement("mv-1", item.id, T0));
    expect(await s2.items.list()).toEqual([]);
    expect(await s2.movements.list()).toEqual([]);
  });

  it("stores seeded from the same arrays are independent", async () => {
    const items = [makeItem("Pen")];
    const s1 = createInMemoryStore({ items });
    const s2 = createInMemoryStore({ items });
    await s1.items.delete(items[0]?.id ?? asItemId("x"));
    expect(await s1.items.list()).toEqual([]);
    expect(await s2.items.list()).toHaveLength(1);
  });
});

describe("commitChange", () => {
  it("saves the item and appends the movement", async () => {
    const item = makeItem("Pen");
    const store = createInMemoryStore({ items: [item] });
    const updated: Item = { ...item, quantity: 4 };
    const m = movement("mv-1", item.id, T0);
    await commitChange(store, { item: updated, movement: m });
    expect(await store.items.get(item.id)).toEqual(updated);
    expect(await store.movements.list()).toEqual([m]);
    expect(await store.loans.list()).toEqual([]);
  });

  it("inserts a new item when it does not exist yet", async () => {
    const item = makeItem("Pen");
    const store = createInMemoryStore();
    await commitChange(store, {
      item,
      movement: movement("mv-1", item.id, T0),
    });
    expect(await store.items.list()).toEqual([item]);
  });

  it("saves the loan when present", async () => {
    const item = makeItem("Pen");
    const store = createInMemoryStore({ items: [item] });
    const lent: Item = { ...item, status: "lent" };
    const l = loan("loan-1", item.id);
    const m = StockMovementSchema.parse({
      type: "status_changed",
      id: asMovementId("mv-1"),
      itemId: item.id,
      at: T0,
      from: "active",
      to: "lent",
      loanId: l.id,
    });
    await commitChange(store, { item: lent, movement: m, loan: l });
    expect((await store.items.get(item.id))?.status).toBe("lent");
    expect(await store.movements.list()).toEqual([m]);
    expect(await store.loans.get(l.id)).toEqual(l);
  });

  it("updates an existing loan in place (e.g. on return)", async () => {
    const item = makeItem("Pen");
    const l = loan("loan-1", item.id);
    const other = loan("loan-0", item.id);
    const store = createInMemoryStore({ items: [item], loans: [other, l] });
    const returned: Loan = { ...l, returnedAt: "2026-01-02T00:00:00.000Z" };
    await commitChange(store, {
      item,
      movement: movement("mv-1", item.id, T0),
      loan: returned,
    });
    const loans = await store.loans.list();
    expect(loans.map((x) => x.id)).toEqual(["loan-0", "loan-1"]);
    expect(loans[1]?.returnedAt).toBe("2026-01-02T00:00:00.000Z");
  });

  it("appends movements across successive commits", async () => {
    const item = makeItem("Pen");
    const store = createInMemoryStore();
    await commitChange(store, {
      item,
      movement: movement("mv-1", item.id, T0),
    });
    await commitChange(store, {
      item,
      movement: movement("mv-2", item.id, "2026-01-01T00:00:01.000Z"),
    });
    expect((await store.movements.list()).map((m) => m.id)).toEqual([
      "mv-1",
      "mv-2",
    ]);
    expect(await store.items.list()).toHaveLength(1);
  });

  it("does not mutate the change and is isolated from later mutation", async () => {
    const item = makeItem("Pen");
    const store = createInMemoryStore();
    const change = {
      item: structuredClone(item),
      movement: movement("mv-1", item.id, T0),
    };
    const snapshot = structuredClone(change);
    await commitChange(store, change);
    expect(change).toEqual(snapshot);
    (change.item as { name: string }).name = "Changed";
    expect((await store.items.get(item.id))?.name).toBe("Pen");
  });
});

describe("in-memory transaction", () => {
  it("commits and resolves with the callback's value", async () => {
    const item = makeItem("Pen");
    const store = createInMemoryStore();
    const result = await store.transaction?.(async (tx) => {
      await tx.items.save(item);
      return 42;
    });
    expect(result).toBe(42);
    expect(await store.items.list()).toEqual([item]);
  });

  it("restores every repository and order when the callback rejects", async () => {
    const c = ctx();
    const a = makeItem("A", c);
    const b = makeItem("B", c);
    const l = loan("loan-1", a.id);
    const store = createInMemoryStore({ items: [a, b], loans: [l] });
    const boom = new Error("boom");
    await expect(
      store.transaction?.(async (tx) => {
        await tx.items.save({ ...a, name: "A2" });
        await tx.items.delete(b.id);
        await tx.items.save(makeItem("C", c));
        await tx.loans.delete(l.id);
        await tx.movements.save(movement("mv-1", a.id, T0));
        throw boom;
      }),
    ).rejects.toBe(boom);
    expect(await store.items.list()).toEqual([a, b]);
    expect(await store.loans.list()).toEqual([l]);
    expect(await store.movements.list()).toEqual([]);
  });

  it("restores only the inner snapshot when a nested transaction rejects", async () => {
    const c = ctx();
    const a = makeItem("A", c);
    const b = makeItem("B", c);
    const store = createInMemoryStore();
    await store.transaction?.(async (tx) => {
      await tx.items.save(a);
      await tx
        .transaction?.(async (inner) => {
          await inner.items.save(b);
          throw new Error("inner");
        })
        .catch(() => undefined);
    });
    expect(await store.items.list()).toEqual([a]);
  });
});

describe("commitChange with a transaction", () => {
  it("rolls back the item write when the movement save fails", async () => {
    const item = makeItem("Pen");
    const store = createInMemoryStore({ items: [item] });
    const boom = new Error("movement write failed");
    vi.spyOn(store.movements, "save").mockRejectedValueOnce(boom);
    await expect(
      commitChange(store, {
        item: { ...item, quantity: 99 },
        movement: movement("mv-1", item.id, T0),
      }),
    ).rejects.toBe(boom);
    expect(await store.items.get(item.id)).toEqual(item);
    expect(await store.movements.list()).toEqual([]);
  });

  it("rolls back the item and movement writes when the loan save fails", async () => {
    const item = makeItem("Pen");
    const store = createInMemoryStore({ items: [item] });
    const boom = new Error("loan write failed");
    vi.spyOn(store.loans, "save").mockRejectedValueOnce(boom);
    await expect(
      commitChange(store, {
        item: { ...item, status: "lent" },
        movement: movement("mv-1", item.id, T0),
        loan: loan("loan-1", item.id),
      }),
    ).rejects.toBe(boom);
    expect(await store.items.get(item.id)).toEqual(item);
    expect(await store.movements.list()).toEqual([]);
    expect(await store.loans.list()).toEqual([]);
  });

  it("writes through the transaction-scoped store, not the outer one", async () => {
    const item = makeItem("Pen");
    const inner = createInMemoryStore();
    const outer = createInMemoryStore();
    const store: InventoryStore = {
      ...outer,
      transaction: vi.fn((fn) => fn(inner)) as NonNullable<
        InventoryStore["transaction"]
      >,
    };
    const m = movement("mv-1", item.id, T0);
    await commitChange(store, { item, movement: m });
    expect(store.transaction).toHaveBeenCalledTimes(1);
    expect(await inner.items.list()).toEqual([item]);
    expect(await inner.movements.list()).toEqual([m]);
    expect(await outer.items.list()).toEqual([]);
    expect(await outer.movements.list()).toEqual([]);
  });

  it("a spread store with a replaced repository writes to the replacement", async () => {
    const item = makeItem("Pen");
    const custom = createInMemoryRepository<StockMovement, MovementId>();
    const base = createInMemoryStore();
    const store: InventoryStore = { ...base, movements: custom };
    const m = movement("mv-1", item.id, T0);
    await commitChange(store, { item, movement: m });
    expect(await custom.list()).toEqual([m]);
    expect(await base.movements.list()).toEqual([]);
    expect(await base.items.list()).toEqual([item]);
  });

  it("a spread store rolls back built-in repositories when a replacement fails", async () => {
    const item = makeItem("Pen");
    const boom = new Error("custom movement write failed");
    const custom = createInMemoryRepository<StockMovement, MovementId>();
    vi.spyOn(custom, "save").mockRejectedValueOnce(boom);
    const base = createInMemoryStore({ items: [item] });
    const store: InventoryStore = { ...base, movements: custom };
    await expect(
      commitChange(store, {
        item: { ...item, quantity: 99 },
        movement: movement("mv-1", item.id, T0),
      }),
    ).rejects.toBe(boom);
    expect(await base.items.get(item.id)).toEqual(item);
  });

  it("without a transaction, keeps earlier writes when a later save fails", async () => {
    const item = makeItem("Pen");
    const { transaction: _omit, ...store } = createInMemoryStore({
      items: [item],
    });
    const boom = new Error("movement write failed");
    vi.spyOn(store.movements, "save").mockRejectedValueOnce(boom);
    const updated: Item = { ...item, quantity: 99 };
    await expect(
      commitChange(store, {
        item: updated,
        movement: movement("mv-1", item.id, T0),
      }),
    ).rejects.toBe(boom);
    expect(await store.items.get(item.id)).toEqual(updated);
    expect(await store.movements.list()).toEqual([]);
  });
});

describe("historyOf", () => {
  const itemA = asItemId("item-a");
  const itemB = asItemId("item-b");

  it("returns an empty array when the item has no movements", async () => {
    const store = createInMemoryStore();
    expect(await historyOf(store, itemA)).toEqual([]);
  });

  it("returns only the movements of the given item", async () => {
    const store = createInMemoryStore({
      movements: [
        movement("m1", itemA, T0),
        movement("m2", itemB, T0),
        movement("m3", itemA, "2026-01-01T00:00:01.000Z"),
      ],
    });
    expect((await historyOf(store, itemA)).map((m) => m.id)).toEqual([
      "m1",
      "m3",
    ]);
    expect((await historyOf(store, itemB)).map((m) => m.id)).toEqual(["m2"]);
  });

  it("sorts by at ascending regardless of insertion order", async () => {
    const store = createInMemoryStore({
      movements: [
        movement("late", itemA, "2026-03-01T00:00:00.000Z"),
        movement("early", itemA, "2026-01-01T00:00:00.000Z"),
        movement("mid", itemA, "2026-02-01T00:00:00.000Z"),
      ],
    });
    expect((await historyOf(store, itemA)).map((m) => m.id)).toEqual([
      "early",
      "mid",
      "late",
    ]);
  });

  it("breaks ties on at by insertion order", async () => {
    const store = createInMemoryStore();
    for (const id of ["z", "a", "m"]) {
      await store.movements.save(movement(id, itemA, T0));
    }
    await store.movements.save(
      movement("before", itemA, "2025-12-31T23:59:59.999Z"),
    );
    expect((await historyOf(store, itemA)).map((m) => m.id)).toEqual([
      "before",
      "z",
      "a",
      "m",
    ]);
  });

  it("includes all movement variants", async () => {
    const moved = StockMovementSchema.parse({
      type: "moved",
      id: asMovementId("mv"),
      itemId: itemA,
      at: "2026-01-02T00:00:00.000Z",
      to: asLocationId("loc-1"),
    });
    const store = createInMemoryStore({
      movements: [moved, movement("q", itemA, T0)],
    });
    const history = await historyOf(store, itemA);
    expect(history.map((m) => m.type)).toEqual(["quantity_changed", "moved"]);
  });

  it("returned array is a copy that does not affect the store", async () => {
    const store = createInMemoryStore({
      movements: [movement("m1", itemA, T0)],
    });
    const h = await historyOf(store, itemA);
    h.pop();
    expect(await historyOf(store, itemA)).toHaveLength(1);
  });
});
