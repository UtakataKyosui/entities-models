import { describe, expect, it } from "vitest";
import {
  createCategory,
  createItem,
  fixedClock,
  type OpContext,
  sequentialIdGenerator,
} from "../models/index.js";
import * as core from "./index.js";
import {
  buildTree,
  commitChange,
  consume,
  createInMemoryStore,
  filterItems,
  getDescendantIds,
  historyOf,
  lendItem,
  restock,
  returnItem,
} from "./index.js";

function unwrap<T>(
  r: { ok: true; value: T } | { ok: false; error: unknown },
): T {
  if (!r.ok) throw new Error(`unexpected error: ${JSON.stringify(r.error)}`);
  return r.value;
}

describe("core index", () => {
  it("re-exports every runtime export of each module", async () => {
    const modules = await Promise.all([
      import("./persist.js"),
      import("./query.js"),
      import("./repository.js"),
      import("./stock.js"),
      import("./tree.js"),
    ]);
    const exported = new Set(Object.keys(core));
    for (const mod of modules) {
      for (const key of Object.keys(mod)) {
        expect(exported, `missing export: ${key}`).toContain(key);
      }
    }
  });

  it("runs an end-to-end flow through the public API", async () => {
    const ctx: OpContext = {
      clock: fixedClock("2026-01-01T00:00:00.000Z"),
      ids: sequentialIdGenerator("t"),
    };
    const store = createInMemoryStore();

    const kitchen = unwrap(createCategory({ name: "Kitchen" }, ctx));
    const tableware = unwrap(
      createCategory({ name: "Tableware", parentId: kitchen.id }, ctx),
    );
    const categories = [kitchen, tableware];

    const cup = unwrap(
      createItem({ name: "Cup", quantity: 2, categoryId: tableware.id }, ctx),
    );
    await store.items.save(cup);

    const restocked = unwrap(restock(cup, { amount: 3 }, ctx));
    await commitChange(store, restocked);
    const consumed = unwrap(consume(restocked.item, { amount: 1 }, ctx));
    await commitChange(store, consumed);
    expect(consumed.item.quantity).toBe(4);

    const lent = unwrap(lendItem(consumed.item, { borrower: "Alice" }, ctx));
    await commitChange(store, lent);
    expect(lent.item.status).toBe("lent");

    const returned = unwrap(returnItem(lent.item, lent.loan, {}, ctx));
    await commitChange(store, returned);

    expect(await store.items.get(cup.id)).toEqual(returned.item);
    expect((await store.loans.get(lent.loan.id))?.returnedAt).toBe(
      "2026-01-01T00:00:00.000Z",
    );

    const history = await historyOf(store, cup.id);
    expect(history.map((m) => m.type)).toEqual([
      "quantity_changed",
      "quantity_changed",
      "status_changed",
      "status_changed",
    ]);

    const items = await store.items.list();
    const kitchenIds = [
      kitchen.id,
      ...getDescendantIds(categories, kitchen.id),
    ];
    expect(filterItems(items, { categoryIds: [kitchen.id] })).toEqual([]);
    expect(
      filterItems(items, { categoryIds: kitchenIds, status: "active" }),
    ).toHaveLength(1);

    const tree = buildTree(categories);
    expect(tree).toHaveLength(1);
    expect(tree[0]?.node.name).toBe("Kitchen");
    expect(tree[0]?.children.map((c) => c.node.name)).toEqual(["Tableware"]);
  });
});
