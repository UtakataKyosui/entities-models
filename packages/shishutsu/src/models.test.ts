import { describe, expect, expectTypeOf, it, vi } from "vitest";
import { z } from "zod";
import {
  type CreateExpensePlanInput,
  createExpensePlan,
  type ExpensePlan,
  type ExpensePlanId,
  fixedClock,
  parseExpensePlan,
  type Result,
  sequentialIdGenerator,
  updateExpensePlan,
} from "./models.js";

const at = "2026-03-05T00:00:00.000Z";
const later = "2026-03-06T00:00:00.000Z";
const input: CreateExpensePlanInput = {
  title: " ノートパソコン ",
  category: "家電",
  estimate: { amount: "150000.50", currency: "JPY" },
  earliestDate: "2026-04-01",
  deadline: "2026-06-30",
};

function unwrap<T>(r: Result<T>): T {
  if (!r.ok) throw new Error(r.error.message);
  return r.value;
}
const ctx = () => ({
  clock: fixedClock(at),
  ids: sequentialIdGenerator("expense"),
});

describe("createExpensePlan", () => {
  it("creates a frozen, canonical, JSON-safe planned expense", () => {
    const plan = unwrap(createExpensePlan(input, ctx()));
    expect(plan).toEqual({
      title: "ノートパソコン",
      category: "家電",
      estimate: { amount: "150000.5", currency: "JPY" },
      priority: "medium",
      earliestDate: "2026-04-01",
      deadline: "2026-06-30",
      id: "expense-1",
      status: "planned",
      createdAt: at,
      updatedAt: at,
    });
    expect(Object.isFrozen(plan)).toBe(true);
    expect(Object.isFrozen(plan.estimate)).toBe(true);
    expect(unwrap(parseExpensePlan(JSON.parse(JSON.stringify(plan))))).toEqual(
      plan,
    );
  });

  it("keeps an explicit priority", () => {
    const plan = unwrap(
      createExpensePlan({ ...input, priority: "high" }, ctx()),
    );
    expect(plan.priority).toBe("high");
  });

  it.each([
    ["1e5"],
    ["-1"],
    ["+1"],
    ["01"],
    ["Infinity"],
    ["0x1f"],
    ["1.1234567"],
  ])("rejects amount %s before calling ids or clock", (amount) => {
    const now = vi.fn(() => at);
    const generate = vi.fn(() => "expense-1");
    const result = createExpensePlan(
      { ...input, estimate: { amount, currency: "JPY" } },
      { clock: { now }, ids: { generate } },
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("VALIDATION_FAILED");
    expect(now).not.toHaveBeenCalled();
    expect(generate).not.toHaveBeenCalled();
  });

  it("rejects earliestDate after deadline before calling ids or clock", () => {
    const now = vi.fn(() => at);
    const generate = vi.fn(() => "expense-1");
    const result = createExpensePlan(
      { ...input, earliestDate: "2026-07-01" },
      { clock: { now }, ids: { generate } },
    );
    expect(result).toMatchObject({
      ok: false,
      error: {
        code: "VALIDATION_FAILED",
        details: { issues: [expect.objectContaining({ path: ["deadline"] })] },
      },
    });
    expect(now).not.toHaveBeenCalled();
    expect(generate).not.toHaveBeenCalled();
  });

  it("brands IDs separately from other entities", () => {
    const OtherIdSchema = z.string().min(1).brand<"OtherId">();
    type OtherId = z.infer<typeof OtherIdSchema>;
    expectTypeOf<ExpensePlanId>().not.toExtend<OtherId>();
    expectTypeOf<OtherId>().not.toExtend<ExpensePlanId>();
    expectTypeOf<ExpensePlan["id"]>().toEqualTypeOf<ExpensePlanId>();
  });
});

describe("parseExpensePlan", () => {
  it("requires purchase exactly when purchased", () => {
    const plan = unwrap(createExpensePlan(input, ctx()));
    expect(parseExpensePlan({ ...plan, status: "purchased" })).toMatchObject({
      ok: false,
      error: { code: "VALIDATION_FAILED" },
    });
    const purchase = {
      date: "2026-05-01",
      amount: { amount: "1", currency: "JPY" },
    };
    expect(parseExpensePlan({ ...plan, purchase }).ok).toBe(false);
    expect(
      parseExpensePlan({ ...plan, status: "purchased", purchase }).ok,
    ).toBe(true);
  });

  it("requires a purchase amount in the estimate currency", () => {
    const plan = unwrap(createExpensePlan(input, ctx()));
    expect(
      parseExpensePlan({
        ...plan,
        status: "purchased",
        purchase: {
          date: "2026-05-01",
          amount: { amount: "1", currency: "USD" },
        },
      }),
    ).toMatchObject({
      ok: false,
      error: {
        code: "VALIDATION_FAILED",
        details: {
          issues: [
            expect.objectContaining({
              path: ["purchase", "amount", "currency"],
            }),
          ],
        },
      },
    });
  });

  it("requires purchase date on or after the plan creation date", () => {
    const plan = unwrap(createExpensePlan(input, ctx()));
    const invalid = parseExpensePlan({
      ...plan,
      status: "purchased",
      purchase: {
        date: "2026-03-04",
        amount: { amount: "1", currency: "JPY" },
      },
    });
    expect(invalid).toMatchObject({
      ok: false,
      error: {
        code: "VALIDATION_FAILED",
        details: {
          issues: [expect.objectContaining({ path: ["purchase", "date"] })],
        },
      },
    });
    expect(
      parseExpensePlan({
        ...plan,
        status: "purchased",
        purchase: {
          date: "2026-03-05",
          amount: { amount: "1", currency: "JPY" },
        },
      }).ok,
    ).toBe(true);
  });

  it("rejects unknown keys and explicit undefined optional fields", () => {
    const plan = unwrap(createExpensePlan(input, ctx()));
    expect(parseExpensePlan({ ...plan, extra: 1 }).ok).toBe(false);
    expect(parseExpensePlan({ ...plan, notes: undefined }).ok).toBe(false);
  });
});

describe("updateExpensePlan", () => {
  it("keeps undefined, clears null, and does not mutate the input", () => {
    const plan = unwrap(createExpensePlan({ ...input, notes: "メモ" }, ctx()));
    const snapshot = structuredClone(plan);
    const updated = unwrap(
      updateExpensePlan(
        plan,
        {
          title: undefined,
          priority: "low",
          estimate: { amount: "120000.00", currency: "JPY" },
          notes: null,
          earliestDate: null,
          deadline: undefined,
        },
        { clock: fixedClock(later) },
      ),
    );
    expect(updated).toEqual({
      title: "ノートパソコン",
      category: "家電",
      estimate: { amount: "120000", currency: "JPY" },
      priority: "low",
      deadline: "2026-06-30",
      id: "expense-1",
      status: "planned",
      createdAt: at,
      updatedAt: later,
    });
    expect("notes" in updated).toBe(false);
    expect(plan).toEqual(snapshot);
  });

  it("rejects invalid merged records before reading the clock", () => {
    const plan = unwrap(createExpensePlan(input, ctx()));
    const now = vi.fn(() => later);
    expect(
      updateExpensePlan(plan, { deadline: "2026-03-01" }, { clock: { now } }),
    ).toMatchObject({ ok: false, error: { code: "VALIDATION_FAILED" } });
    expect(
      updateExpensePlan(
        plan,
        { estimate: { amount: "1e3", currency: "JPY" } },
        { clock: { now } },
      ),
    ).toMatchObject({ ok: false, error: { code: "VALIDATION_FAILED" } });
    expect(
      updateExpensePlan(plan, { title: "  " }, { clock: { now } }),
    ).toMatchObject({ ok: false, error: { code: "VALIDATION_FAILED" } });
    expect(now).not.toHaveBeenCalled();
  });

  it("only updates planned expenses", () => {
    const plan = unwrap(createExpensePlan(input, ctx()));
    const cancelled = unwrap(
      parseExpensePlan({ ...plan, status: "cancelled" }),
    );
    expect(
      updateExpensePlan(
        cancelled,
        { title: "x" },
        { clock: fixedClock(later) },
      ),
    ).toMatchObject({
      ok: false,
      error: {
        code: "INVALID_TRANSITION",
        details: { from: "cancelled", to: "planned" },
      },
    });
  });
});
