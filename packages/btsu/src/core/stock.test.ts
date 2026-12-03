import { describe, expect, it } from "vitest";
import {
  asItemId,
  asLoanId,
  asLocationId,
  type Clock,
  type CreateItemInput,
  createItem,
  fixedClock,
  type IdGenerator,
  ITEM_STATUSES,
  type Item,
  type ItemStatus,
  type Loan,
  LoanSchema,
  type OpContext,
  StockMovementSchema,
  sequentialIdGenerator,
} from "../models/index.js";
import {
  ALLOWED_TRANSITIONS,
  adjustQuantity,
  canTransition,
  changeStatus,
  consume,
  disposeItem,
  lendItem,
  moveItem,
  restock,
  returnItem,
  setQuantity,
} from "./stock.js";

const CREATED = "2025-12-31T00:00:00.000Z";
const NOW = "2026-01-01T00:00:00.000Z";
const LOC_A = asLocationId("loc-a");
const LOC_B = asLocationId("loc-b");

type CountingCtx = OpContext & { calls: { now: number; ids: number } };

function makeCtx(at: string = NOW, prefix = "id"): CountingCtx {
  const calls = { now: 0, ids: 0 };
  const clock = fixedClock(at);
  const gen = sequentialIdGenerator(prefix);
  const countingClock: Clock = {
    now: () => {
      calls.now += 1;
      return clock.now();
    },
  };
  const countingIds: IdGenerator = {
    generate: () => {
      calls.ids += 1;
      return gen.generate();
    },
  };
  return { clock: countingClock, ids: countingIds, calls };
}

function makeItem(
  overrides: Omit<Partial<CreateItemInput>, "status"> & {
    status?: ItemStatus;
  } = {},
): Item {
  const { status, ...input } = overrides;
  const r = createItem(
    { name: "Milk", quantity: 5, ...input },
    { clock: fixedClock(CREATED), ids: sequentialIdGenerator("item") },
  );
  if (!r.ok) throw new Error(r.error.message);
  return status === undefined ? r.value : { ...r.value, status };
}

/** Deep-freezes and snapshots, so mutation either throws or is detected. */
function frozen<T>(value: T): { value: T; snapshot: T } {
  const snapshot = structuredClone(value);
  const deepFreeze = (v: unknown): void => {
    if (v && typeof v === "object") {
      Object.freeze(v);
      for (const x of Object.values(v)) deepFreeze(x);
    }
  };
  deepFreeze(value);
  return { value, snapshot };
}

function expectErr(
  r: { ok: boolean; error?: { code: string } },
  code: string,
): void {
  expect(r.ok).toBe(false);
  if (!r.ok) expect(r.error?.code).toBe(code);
}

function openLoan(item: Item, overrides: Partial<Loan> = {}): Loan {
  return LoanSchema.parse({
    id: "loan-x",
    itemId: item.id,
    borrower: "Alice",
    lentAt: CREATED,
    ...overrides,
  });
}

const LONG_REASON = "x".repeat(2001);

describe("ALLOWED_TRANSITIONS / canTransition", () => {
  it("matches the design table", () => {
    expect(ALLOWED_TRANSITIONS).toEqual({
      active: ["lent", "lost", "disposed", "archived"],
      lent: ["active"],
      lost: ["active", "disposed", "archived"],
      archived: ["active", "lost", "disposed"],
      disposed: [],
    });
  });

  it("disposed is terminal", () => {
    for (const to of ITEM_STATUSES) {
      expect(canTransition("disposed", to)).toBe(false);
    }
  });

  it("never allows self-transitions", () => {
    for (const s of ITEM_STATUSES) expect(canTransition(s, s)).toBe(false);
  });

  it("agrees with the table for every pair", () => {
    for (const from of ITEM_STATUSES) {
      for (const to of ITEM_STATUSES) {
        expect(canTransition(from, to)).toBe(
          ALLOWED_TRANSITIONS[from].includes(to),
        );
      }
    }
  });

  it("contains the lent edges", () => {
    expect(canTransition("active", "lent")).toBe(true);
    expect(canTransition("lent", "active")).toBe(true);
    expect(canTransition("lent", "lost")).toBe(false);
  });

  it("is frozen", () => {
    expect(Object.isFrozen(ALLOWED_TRANSITIONS)).toBe(true);
    expect(Object.isFrozen(ALLOWED_TRANSITIONS.active)).toBe(true);
  });
});

describe("adjustQuantity", () => {
  it("adds a positive delta", () => {
    const { value: item, snapshot } = frozen(makeItem());
    const ctx = makeCtx();
    const r = adjustQuantity(item, { delta: 2, reason: "found" }, ctx);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.item).toEqual({ ...snapshot, quantity: 7, updatedAt: NOW });
    expect(r.value.movement).toEqual({
      id: "id-1",
      itemId: item.id,
      at: NOW,
      reason: "found",
      type: "quantity_changed",
      cause: "adjust",
      before: 5,
      after: 7,
      delta: 2,
    });
    expect(StockMovementSchema.parse(r.value.movement)).toEqual(
      r.value.movement,
    );
    expect(ctx.calls).toEqual({ now: 1, ids: 1 });
    expect(item).toEqual(snapshot);
  });

  it("subtracts a negative delta down to exactly 0, without reason key", () => {
    const item = makeItem();
    const r = adjustQuantity(item, { delta: -5 }, makeCtx());
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.item.quantity).toBe(0);
    expect(r.value.movement).toMatchObject({ before: 5, after: 0, delta: -5 });
    expect("reason" in r.value.movement).toBe(false);
  });

  it("supports decimals", () => {
    const r = adjustQuantity(
      makeItem({ quantity: 1 }),
      { delta: 0.5 },
      makeCtx(),
    );
    expect(r.ok && r.value.item.quantity).toBe(1.5);
  });

  it.each([0, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])(
    "rejects delta %s with INVALID_QUANTITY",
    (delta) => {
      const ctx = makeCtx();
      expectErr(adjustQuantity(makeItem(), { delta }, ctx), "INVALID_QUANTITY");
      expect(ctx.calls).toEqual({ now: 0, ids: 0 });
    },
  );

  it("rejects a delta whose result overflows to Infinity", () => {
    const ctx = makeCtx();
    const r = adjustQuantity(
      makeItem({ quantity: Number.MAX_VALUE }),
      { delta: Number.MAX_VALUE },
      ctx,
    );
    expectErr(r, "INVALID_QUANTITY");
    expect(!r.ok && r.error.details).toEqual({
      quantity: Number.MAX_VALUE,
      delta: Number.MAX_VALUE,
    });
    expect(ctx.calls).toEqual({ now: 0, ids: 0 });
  });

  it("returns INSUFFICIENT_QUANTITY when the result would be negative", () => {
    const ctx = makeCtx();
    const r = adjustQuantity(makeItem(), { delta: -6 }, ctx);
    expectErr(r, "INSUFFICIENT_QUANTITY");
    if (!r.ok) expect(r.error.details).toEqual({ available: 5, requested: 6 });
    expect(ctx.calls).toEqual({ now: 0, ids: 0 });
  });

  it("requires status active (checked before the quantity)", () => {
    const ctx = makeCtx();
    const r = adjustQuantity(
      makeItem({ status: "archived" }),
      { delta: 0 },
      ctx,
    );
    expectErr(r, "ITEM_NOT_ACTIVE");
    if (!r.ok) expect(r.error.details).toEqual({ status: "archived" });
    expect(ctx.calls).toEqual({ now: 0, ids: 0 });
  });

  it("rejects a reason over 2000 chars with VALIDATION_FAILED", () => {
    const ctx = makeCtx();
    expectErr(
      adjustQuantity(makeItem(), { delta: 1, reason: LONG_REASON }, ctx),
      "VALIDATION_FAILED",
    );
    expect(ctx.calls).toEqual({ now: 0, ids: 0 });
  });
});

describe("setQuantity", () => {
  it("sets an absolute quantity", () => {
    const { value: item, snapshot } = frozen(makeItem());
    const ctx = makeCtx();
    const r = setQuantity(item, { quantity: 2, reason: "recount" }, ctx);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.item).toEqual({ ...snapshot, quantity: 2, updatedAt: NOW });
    expect(r.value.movement).toEqual({
      id: "id-1",
      itemId: item.id,
      at: NOW,
      reason: "recount",
      type: "quantity_changed",
      cause: "adjust",
      before: 5,
      after: 2,
      delta: -3,
    });
    expect(ctx.calls).toEqual({ now: 1, ids: 1 });
    expect(item).toEqual(snapshot);
  });

  it("allows 0", () => {
    const r = setQuantity(makeItem(), { quantity: 0 }, makeCtx());
    expect(r.ok && r.value.item.quantity).toBe(0);
  });

  it.each([-1, Number.NaN, Number.POSITIVE_INFINITY])(
    "rejects %s with INVALID_QUANTITY",
    (quantity) => {
      const ctx = makeCtx();
      expectErr(setQuantity(makeItem(), { quantity }, ctx), "INVALID_QUANTITY");
      expect(ctx.calls).toEqual({ now: 0, ids: 0 });
    },
  );

  it("returns NO_CHANGE for the same quantity", () => {
    const ctx = makeCtx();
    expectErr(setQuantity(makeItem(), { quantity: 5 }, ctx), "NO_CHANGE");
    expect(ctx.calls).toEqual({ now: 0, ids: 0 });
  });

  it("requires status active", () => {
    expectErr(
      setQuantity(makeItem({ status: "lost" }), { quantity: 1 }, makeCtx()),
      "ITEM_NOT_ACTIVE",
    );
  });

  it("rejects a long reason", () => {
    expectErr(
      setQuantity(makeItem(), { quantity: 1, reason: LONG_REASON }, makeCtx()),
      "VALIDATION_FAILED",
    );
  });
});

describe("consume", () => {
  it("removes an amount", () => {
    const { value: item, snapshot } = frozen(makeItem());
    const ctx = makeCtx();
    const r = consume(item, { amount: 2, reason: "breakfast" }, ctx);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.item).toEqual({ ...snapshot, quantity: 3, updatedAt: NOW });
    expect(r.value.movement).toEqual({
      id: "id-1",
      itemId: item.id,
      at: NOW,
      reason: "breakfast",
      type: "quantity_changed",
      cause: "consume",
      before: 5,
      after: 3,
      delta: -2,
    });
    expect(ctx.calls).toEqual({ now: 1, ids: 1 });
    expect(item).toEqual(snapshot);
  });

  it("can consume everything", () => {
    const r = consume(makeItem(), { amount: 5 }, makeCtx());
    expect(r.ok && r.value.item.quantity).toBe(0);
  });

  it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY])(
    "rejects amount %s with INVALID_QUANTITY",
    (amount) => {
      const ctx = makeCtx();
      expectErr(consume(makeItem(), { amount }, ctx), "INVALID_QUANTITY");
      expect(ctx.calls).toEqual({ now: 0, ids: 0 });
    },
  );

  it("returns INSUFFICIENT_QUANTITY when amount > quantity", () => {
    const ctx = makeCtx();
    const r = consume(makeItem(), { amount: 5.5 }, ctx);
    expectErr(r, "INSUFFICIENT_QUANTITY");
    if (!r.ok) {
      expect(r.error.details).toEqual({ available: 5, requested: 5.5 });
    }
    expect(ctx.calls).toEqual({ now: 0, ids: 0 });
  });

  it("requires status active", () => {
    expectErr(
      consume(makeItem({ status: "lent" }), { amount: 1 }, makeCtx()),
      "ITEM_NOT_ACTIVE",
    );
  });

  it("rejects a long reason", () => {
    expectErr(
      consume(makeItem(), { amount: 1, reason: LONG_REASON }, makeCtx()),
      "VALIDATION_FAILED",
    );
  });
});

describe("restock", () => {
  it("adds an amount", () => {
    const { value: item, snapshot } = frozen(makeItem());
    const ctx = makeCtx();
    const r = restock(item, { amount: 10 }, ctx);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.item).toEqual({ ...snapshot, quantity: 15, updatedAt: NOW });
    expect(r.value.movement).toEqual({
      id: "id-1",
      itemId: item.id,
      at: NOW,
      type: "quantity_changed",
      cause: "restock",
      before: 5,
      after: 15,
      delta: 10,
    });
    expect(ctx.calls).toEqual({ now: 1, ids: 1 });
    expect(item).toEqual(snapshot);
  });

  it.each([0, -3, Number.NaN, Number.NEGATIVE_INFINITY])(
    "rejects amount %s with INVALID_QUANTITY",
    (amount) => {
      const ctx = makeCtx();
      expectErr(restock(makeItem(), { amount }, ctx), "INVALID_QUANTITY");
      expect(ctx.calls).toEqual({ now: 0, ids: 0 });
    },
  );

  it("rejects an amount whose result overflows to Infinity", () => {
    const ctx = makeCtx();
    const r = restock(
      makeItem({ quantity: Number.MAX_VALUE }),
      { amount: Number.MAX_VALUE },
      ctx,
    );
    expectErr(r, "INVALID_QUANTITY");
    expect(!r.ok && r.error.details).toEqual({
      quantity: Number.MAX_VALUE,
      amount: Number.MAX_VALUE,
    });
    expect(ctx.calls).toEqual({ now: 0, ids: 0 });
  });

  it.each<ItemStatus>(["lent", "lost", "disposed", "archived"])(
    "requires status active (got %s)",
    (status) => {
      expectErr(
        restock(makeItem({ status }), { amount: 1 }, makeCtx()),
        "ITEM_NOT_ACTIVE",
      );
    },
  );

  it("rejects a long reason", () => {
    expectErr(
      restock(makeItem(), { amount: 1, reason: LONG_REASON }, makeCtx()),
      "VALIDATION_FAILED",
    );
  });
});

describe("moveItem", () => {
  it("moves from one location to another", () => {
    const { value: item, snapshot } = frozen(makeItem({ locationId: LOC_A }));
    const ctx = makeCtx();
    const r = moveItem(item, { to: LOC_B, reason: "tidy" }, ctx);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.item).toEqual({
      ...snapshot,
      locationId: LOC_B,
      updatedAt: NOW,
    });
    expect(r.value.movement).toEqual({
      id: "id-1",
      itemId: item.id,
      at: NOW,
      reason: "tidy",
      type: "moved",
      from: LOC_A,
      to: LOC_B,
    });
    expect(ctx.calls).toEqual({ now: 1, ids: 1 });
    expect(item).toEqual(snapshot);
  });

  it("sets a location on an item without one (from key omitted)", () => {
    const r = moveItem(makeItem(), { to: LOC_A }, makeCtx());
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.item.locationId).toBe(LOC_A);
    expect("from" in r.value.movement).toBe(false);
    expect(r.value.movement).toMatchObject({ type: "moved", to: LOC_A });
  });

  it("removes the location with null (key omitted, to omitted)", () => {
    const r = moveItem(
      makeItem({ locationId: LOC_A }),
      { to: null },
      makeCtx(),
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect("locationId" in r.value.item).toBe(false);
    expect("to" in r.value.movement).toBe(false);
    expect(r.value.movement).toMatchObject({ type: "moved", from: LOC_A });
    expect(StockMovementSchema.parse(r.value.movement)).toEqual(
      r.value.movement,
    );
  });

  it.each<ItemStatus>(["active", "lost", "archived"])(
    "is allowed for status %s",
    (status) => {
      expect(moveItem(makeItem({ status }), { to: LOC_A }, makeCtx()).ok).toBe(
        true,
      );
    },
  );

  it.each<ItemStatus>(["disposed", "lent"])(
    "returns ITEM_NOT_ACTIVE for status %s",
    (status) => {
      const ctx = makeCtx();
      expectErr(
        moveItem(makeItem({ status }), { to: LOC_A }, ctx),
        "ITEM_NOT_ACTIVE",
      );
      expect(ctx.calls).toEqual({ now: 0, ids: 0 });
    },
  );

  it("returns NO_CHANGE for the same location", () => {
    const ctx = makeCtx();
    expectErr(
      moveItem(makeItem({ locationId: LOC_A }), { to: LOC_A }, ctx),
      "NO_CHANGE",
    );
    expect(ctx.calls).toEqual({ now: 0, ids: 0 });
  });

  it("returns NO_CHANGE when both are absent", () => {
    expectErr(moveItem(makeItem(), { to: null }, makeCtx()), "NO_CHANGE");
  });

  it("rejects a long reason", () => {
    expectErr(
      moveItem(makeItem(), { to: LOC_A, reason: LONG_REASON }, makeCtx()),
      "VALIDATION_FAILED",
    );
  });
});

describe("changeStatus", () => {
  it("changes active → archived", () => {
    const { value: item, snapshot } = frozen(makeItem({ locationId: LOC_A }));
    const ctx = makeCtx();
    const r = changeStatus(item, { to: "archived", reason: "season" }, ctx);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.item).toEqual({
      ...snapshot,
      status: "archived",
      updatedAt: NOW,
    });
    expect(r.value.movement).toEqual({
      id: "id-1",
      itemId: item.id,
      at: NOW,
      reason: "season",
      type: "status_changed",
      from: "active",
      to: "archived",
    });
    expect("loanId" in r.value.movement).toBe(false);
    expect(ctx.calls).toEqual({ now: 1, ids: 1 });
    expect(item).toEqual(snapshot);
  });

  it("accepts every allowed non-lent transition", () => {
    for (const from of ITEM_STATUSES) {
      for (const to of ALLOWED_TRANSITIONS[from]) {
        if (from === "lent" || to === "lent") continue;
        const r = changeStatus(makeItem({ status: from }), { to }, makeCtx());
        expect(r.ok, `${from} → ${to}`).toBe(true);
      }
    }
  });

  it("rejects every disallowed transition with INVALID_TRANSITION", () => {
    for (const from of ITEM_STATUSES) {
      for (const to of ITEM_STATUSES) {
        if (from === to || canTransition(from, to)) continue;
        const ctx = makeCtx();
        const r = changeStatus(makeItem({ status: from }), { to }, ctx);
        expectErr(r, "INVALID_TRANSITION");
        if (!r.ok) expect(r.error.details).toEqual({ from, to });
        expect(ctx.calls).toEqual({ now: 0, ids: 0 });
      }
    }
  });

  it("rejects active → lent and lent → active (use lendItem/returnItem)", () => {
    expectErr(
      changeStatus(makeItem(), { to: "lent" }, makeCtx()),
      "INVALID_TRANSITION",
    );
    expectErr(
      changeStatus(makeItem({ status: "lent" }), { to: "active" }, makeCtx()),
      "INVALID_TRANSITION",
    );
  });

  it("disposed is terminal", () => {
    for (const to of ITEM_STATUSES) {
      if (to === "disposed") continue;
      expectErr(
        changeStatus(makeItem({ status: "disposed" }), { to }, makeCtx()),
        "INVALID_TRANSITION",
      );
    }
  });

  it("returns NO_CHANGE for the same status (checked first)", () => {
    for (const s of ITEM_STATUSES) {
      const ctx = makeCtx();
      expectErr(
        changeStatus(makeItem({ status: s }), { to: s }, ctx),
        "NO_CHANGE",
      );
      expect(ctx.calls).toEqual({ now: 0, ids: 0 });
    }
  });

  it("rejects a long reason", () => {
    expectErr(
      changeStatus(makeItem(), { to: "lost", reason: LONG_REASON }, makeCtx()),
      "VALIDATION_FAILED",
    );
  });
});

describe("disposeItem", () => {
  it("disposes and keeps the quantity", () => {
    const { value: item, snapshot } = frozen(makeItem());
    const ctx = makeCtx();
    const r = disposeItem(item, { reason: "expired" }, ctx);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.item).toEqual({
      ...snapshot,
      status: "disposed",
      quantity: 5,
      updatedAt: NOW,
    });
    expect(r.value.movement).toEqual({
      id: "id-1",
      itemId: item.id,
      at: NOW,
      reason: "expired",
      type: "status_changed",
      from: "active",
      to: "disposed",
    });
    expect(ctx.calls).toEqual({ now: 1, ids: 1 });
    expect(item).toEqual(snapshot);
  });

  it("omits reason when not given", () => {
    const r = disposeItem(makeItem({ status: "lost" }), {}, makeCtx());
    expect(r.ok).toBe(true);
    if (r.ok) expect("reason" in r.value.movement).toBe(false);
  });

  it("returns NO_CHANGE for an already disposed item", () => {
    expectErr(
      disposeItem(makeItem({ status: "disposed" }), {}, makeCtx()),
      "NO_CHANGE",
    );
  });

  it("returns INVALID_TRANSITION for a lent item", () => {
    expectErr(
      disposeItem(makeItem({ status: "lent" }), {}, makeCtx()),
      "INVALID_TRANSITION",
    );
  });
});

describe("lendItem", () => {
  it("creates a loan and marks the item lent", () => {
    const { value: item, snapshot } = frozen(makeItem({ locationId: LOC_A }));
    const ctx = makeCtx();
    const r = lendItem(
      item,
      {
        borrower: "  Bob  ",
        dueAt: "2026-02-01T00:00:00.000Z",
        notes: "careful",
        reason: "camping",
      },
      ctx,
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.loan).toEqual({
      id: "id-1",
      itemId: item.id,
      borrower: "Bob",
      lentAt: NOW,
      dueAt: "2026-02-01T00:00:00.000Z",
      notes: "careful",
    });
    expect(r.value.item).toEqual({
      ...snapshot,
      status: "lent",
      updatedAt: NOW,
    });
    expect(r.value.movement).toEqual({
      id: "id-2",
      itemId: item.id,
      at: NOW,
      reason: "camping",
      type: "status_changed",
      from: "active",
      to: "lent",
      loanId: "id-1",
    });
    expect(ctx.calls).toEqual({ now: 1, ids: 2 });
    expect(item).toEqual(snapshot);
  });

  it("omits optional loan keys when not given", () => {
    const r = lendItem(makeItem(), { borrower: "Bob" }, makeCtx());
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(Object.keys(r.value.loan).sort()).toEqual(
      ["borrower", "id", "itemId", "lentAt"].sort(),
    );
    expect("reason" in r.value.movement).toBe(false);
  });

  it.each<ItemStatus>(["lent", "lost", "disposed", "archived"])(
    "returns INVALID_TRANSITION for status %s",
    (status) => {
      const ctx = makeCtx();
      const r = lendItem(makeItem({ status }), { borrower: "Bob" }, ctx);
      expectErr(r, "INVALID_TRANSITION");
      if (!r.ok) expect(r.error.details).toEqual({ from: status, to: "lent" });
      expect(ctx.calls).toEqual({ now: 0, ids: 0 });
    },
  );

  it.each([
    ["blank borrower", { borrower: "   " }],
    ["too long borrower", { borrower: "b".repeat(201) }],
    ["bad dueAt", { borrower: "Bob", dueAt: "2026-02-01" }],
    ["long notes", { borrower: "Bob", notes: "n".repeat(2001) }],
    ["long reason", { borrower: "Bob", reason: LONG_REASON }],
  ])(
    "returns VALIDATION_FAILED for %s without calling clock/ids",
    (_, input) => {
      const ctx = makeCtx();
      expectErr(lendItem(makeItem(), input, ctx), "VALIDATION_FAILED");
      expect(ctx.calls).toEqual({ now: 0, ids: 0 });
    },
  );

  it("returns VALIDATION_FAILED when the injected id is invalid", () => {
    const ctx: OpContext = {
      clock: fixedClock(NOW),
      ids: { generate: () => "" },
    };
    expectErr(
      lendItem(makeItem(), { borrower: "Bob" }, ctx),
      "VALIDATION_FAILED",
    );
  });
});

describe("lendItem → returnItem round trip", () => {
  it("returns an item created through createItem", () => {
    const created = createItem(
      { name: "カメラ" },
      { clock: fixedClock(CREATED), ids: sequentialIdGenerator("item") },
    );
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const lent = lendItem(created.value, { borrower: "Alice" }, makeCtx());
    expect(lent.ok).toBe(true);
    if (!lent.ok) return;
    expect(lent.value.item.status).toBe("lent");
    const returned = returnItem(
      lent.value.item,
      lent.value.loan,
      {},
      makeCtx("2026-01-02T00:00:00.000Z"),
    );
    expect(returned.ok).toBe(true);
    if (!returned.ok) return;
    expect(returned.value.item.status).toBe("active");
    expect(returned.value.loan.returnedAt).toBe("2026-01-02T00:00:00.000Z");
  });
});

describe("returnItem", () => {
  it("closes the loan and marks the item active", () => {
    const lent = makeItem({ status: "lent" });
    const { value: item, snapshot } = frozen(lent);
    const { value: loan, snapshot: loanSnap } = frozen(openLoan(lent));
    const ctx = makeCtx();
    const r = returnItem(item, loan, { reason: "back" }, ctx);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.loan).toEqual({ ...loanSnap, returnedAt: NOW });
    expect(r.value.item).toEqual({
      ...snapshot,
      status: "active",
      updatedAt: NOW,
    });
    expect(r.value.movement).toEqual({
      id: "id-1",
      itemId: item.id,
      at: NOW,
      reason: "back",
      type: "status_changed",
      from: "lent",
      to: "active",
      loanId: asLoanId("loan-x"),
    });
    expect(ctx.calls).toEqual({ now: 1, ids: 1 });
    expect(item).toEqual(snapshot);
    expect(loan).toEqual(loanSnap);
  });

  it.each<ItemStatus>(["active", "lost", "disposed", "archived"])(
    "returns INVALID_TRANSITION for status %s (checked before the loan)",
    (status) => {
      const item = makeItem({ status });
      const foreign = openLoan(item, { itemId: asItemId("other") });
      const ctx = makeCtx();
      const r = returnItem(item, foreign, {}, ctx);
      expectErr(r, "INVALID_TRANSITION");
      if (!r.ok) {
        expect(r.error.details).toEqual({ from: status, to: "active" });
      }
      expect(ctx.calls).toEqual({ now: 0, ids: 0 });
    },
  );

  it("returns LOAN_MISMATCH for another item's loan", () => {
    const item = makeItem({ status: "lent" });
    const ctx = makeCtx();
    expectErr(
      returnItem(item, openLoan(item, { itemId: asItemId("other") }), {}, ctx),
      "LOAN_MISMATCH",
    );
    expect(ctx.calls).toEqual({ now: 0, ids: 0 });
  });

  it("returns LOAN_MISMATCH for an already returned loan", () => {
    const item = makeItem({ status: "lent" });
    expectErr(
      returnItem(item, openLoan(item, { returnedAt: CREATED }), {}, makeCtx()),
      "LOAN_MISMATCH",
    );
  });

  it("rejects a long reason", () => {
    const item = makeItem({ status: "lent" });
    expectErr(
      returnItem(item, openLoan(item), { reason: LONG_REASON }, makeCtx()),
      "VALIDATION_FAILED",
    );
  });

  it("round-trips with lendItem", () => {
    const ctx = makeCtx();
    const lent = lendItem(makeItem(), { borrower: "Bob" }, ctx);
    if (!lent.ok) throw new Error(lent.error.message);
    const back = returnItem(lent.value.item, lent.value.loan, {}, ctx);
    expect(back.ok).toBe(true);
    if (!back.ok) return;
    expect(back.value.item.status).toBe("active");
    expect(back.value.loan.returnedAt).toBe(NOW);
    expect(back.value.movement.id).toBe("id-3");
    expect(back.value.movement).toMatchObject({ loanId: lent.value.loan.id });
  });
});
