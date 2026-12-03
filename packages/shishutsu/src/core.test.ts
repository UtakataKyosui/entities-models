import { describe, expect, it, vi } from "vitest";
import {
  cancelExpensePlan,
  createInMemoryRepository,
  cumulativePlannedTotals,
  filterExpensePlans,
  markExpensePurchased,
  reopenExpensePlan,
  sortExpensePlans,
  sumDecimalMoney,
  totalPlannedByCurrency,
} from "./core.js";
import {
  type CreateExpensePlanInput,
  createExpensePlan,
  type DecimalMoney,
  type ExpensePlan,
  fixedClock,
  type Result,
  sequentialIdGenerator,
} from "./models.js";

const at = "2026-03-05T00:00:00.000Z";
const later = "2026-03-06T00:00:00.000Z";
const clock = { clock: fixedClock(later) };

function unwrap<T>(r: Result<T>): T {
  if (!r.ok) throw new Error(r.error.message);
  return r.value;
}

function plans(...inputs: CreateExpensePlanInput[]): ExpensePlan[] {
  const ctx = { clock: fixedClock(at), ids: sequentialIdGenerator("expense") };
  return inputs.map((input) => unwrap(createExpensePlan(input, ctx)));
}

const yen = (amount: string): DecimalMoney => ({ amount, currency: "JPY" });
const usd = (amount: string): DecimalMoney => ({ amount, currency: "USD" });

describe("transitions", () => {
  const [plan] = plans({ title: "冷蔵庫", estimate: yen("98000") }) as [
    ExpensePlan,
  ];

  it("marks a plan purchased with the estimate by default", () => {
    const purchased = unwrap(
      markExpensePurchased(plan, { date: "2026-03-10" }, clock),
    );
    expect(purchased).toMatchObject({
      status: "purchased",
      purchase: { date: "2026-03-10", amount: yen("98000") },
      updatedAt: later,
    });
    expect(Object.isFrozen(purchased.purchase)).toBe(true);
    expect(plan.status).toBe("planned");
  });

  it("records a canonical purchase amount and validates it before the clock", () => {
    const purchased = unwrap(
      markExpensePurchased(
        plan,
        { date: "2026-03-10", amount: yen("95000.50") },
        clock,
      ),
    );
    expect(purchased.purchase?.amount).toEqual(yen("95000.5"));

    const now = vi.fn(() => later);
    expect(
      markExpensePurchased(
        plan,
        { date: "2026-03-10", amount: yen("-1") },
        { clock: { now } },
      ),
    ).toMatchObject({ ok: false, error: { code: "VALIDATION_FAILED" } });
    expect(
      markExpensePurchased(plan, { date: "2026-02-30" }, { clock: { now } }),
    ).toMatchObject({ ok: false, error: { code: "VALIDATION_FAILED" } });
    expect(now).not.toHaveBeenCalled();
  });

  it("rejects a purchase in another currency or before creation before the clock", () => {
    const now = vi.fn(() => later);
    expect(
      markExpensePurchased(
        plan,
        { date: "2026-03-10", amount: usd("650") },
        { clock: { now } },
      ),
    ).toMatchObject({
      ok: false,
      error: { code: "VALIDATION_FAILED" },
    });
    expect(
      markExpensePurchased(plan, { date: "2026-03-04" }, { clock: { now } }),
    ).toMatchObject({
      ok: false,
      error: { code: "VALIDATION_FAILED" },
    });
    expect(now).not.toHaveBeenCalled();
    expect(
      unwrap(markExpensePurchased(plan, { date: "2026-03-05" }, clock)).purchase
        ?.date,
    ).toBe("2026-03-05");
  });

  it("cancels and reopens, removing the purchase record", () => {
    const cancelled = unwrap(cancelExpensePlan(plan, clock));
    expect(cancelled.status).toBe("cancelled");
    expect(unwrap(reopenExpensePlan(cancelled, clock)).status).toBe("planned");

    const purchased = unwrap(
      markExpensePurchased(plan, { date: "2026-03-10" }, clock),
    );
    const reopened = unwrap(reopenExpensePlan(purchased, clock));
    expect(reopened.status).toBe("planned");
    expect("purchase" in reopened).toBe(false);
  });

  it("rejects invalid transitions with from and to details", () => {
    const cancelled = unwrap(cancelExpensePlan(plan, clock));
    const purchased = unwrap(
      markExpensePurchased(plan, { date: "2026-03-10" }, clock),
    );
    expect(reopenExpensePlan(plan, clock)).toMatchObject({
      ok: false,
      error: {
        code: "INVALID_TRANSITION",
        details: { from: "planned", to: "planned" },
      },
    });
    expect(cancelExpensePlan(purchased, clock)).toMatchObject({
      ok: false,
      error: {
        code: "INVALID_TRANSITION",
        details: { from: "purchased", to: "cancelled" },
      },
    });
    expect(
      markExpensePurchased(cancelled, { date: "2026-03-10" }, clock),
    ).toMatchObject({ ok: false, error: { code: "INVALID_TRANSITION" } });
  });

  it("validates the input plan first", () => {
    const broken = { ...plan, status: "purchased" } as ExpensePlan;
    expect(reopenExpensePlan(broken, clock)).toMatchObject({
      ok: false,
      error: { code: "VALIDATION_FAILED" },
    });
  });

  it("works with the shared repository", async () => {
    const repo = createInMemoryRepository<ExpensePlan, ExpensePlan["id"]>();
    await repo.save(plan);
    expect(await repo.get(plan.id)).toEqual(plan);
  });
});

describe("queries", () => {
  const all = plans(
    { title: "テレビ", estimate: yen("80000"), priority: "low" },
    {
      title: "ＰＣ",
      category: "家電",
      notes: "仕事用",
      estimate: usd("1200.99"),
      priority: "high",
      deadline: "2026-09-01",
    },
    {
      title: "椅子",
      category: "家具",
      estimate: yen("30000"),
      priority: "high",
      deadline: "2026-05-01",
    },
    {
      title: "机",
      category: "家具",
      estimate: yen("40000"),
      priority: "high",
      earliestDate: "2026-04-01",
    },
    { title: "ランプ", estimate: yen("5000"), priority: "high" },
    { title: "電子レンジ", estimate: yen("20000"), category: "家電" },
  );
  const [tv, pc, chair, desk, lamp, oven] = all as [
    ExpensePlan,
    ExpensePlan,
    ExpensePlan,
    ExpensePlan,
    ExpensePlan,
    ExpensePlan,
  ];

  it("filters by exact fields and normalized query in input order", () => {
    expect(filterExpensePlans(all, { priority: "high" })).toEqual([
      pc,
      chair,
      desk,
      lamp,
    ]);
    expect(filterExpensePlans(all, { category: "家電" })).toEqual([pc, oven]);
    expect(filterExpensePlans(all, { currency: "USD" })).toEqual([pc]);
    expect(filterExpensePlans(all, { query: " pc " })).toEqual([pc]);
    expect(filterExpensePlans(all, { query: "仕事" })).toEqual([pc]);
    expect(filterExpensePlans(all, { query: "家具" })).toEqual([chair, desk]);
    expect(filterExpensePlans(all, { status: "cancelled" })).toEqual([]);
    expect(filterExpensePlans(all)).toEqual(all);
  });

  it("sorts by priority, deadline, earliestDate, createdAt and id", () => {
    const sameDeadline = plans({
      title: "b",
      estimate: yen("1"),
      priority: "high",
      deadline: "2026-05-01",
      earliestDate: "2026-04-01",
    })[0] as ExpensePlan;
    const input = [tv, oven, lamp, desk, sameDeadline, chair, pc];
    const snapshot = [...input];
    expect(sortExpensePlans(input)).toEqual([
      chair,
      sameDeadline,
      pc,
      lamp,
      desk,
      oven,
      tv,
    ]);
    expect(input).toEqual(snapshot);
  });

  it("orders ties by createdAt and then id", () => {
    const a = { ...lamp, id: "expense-b", createdAt: at } as ExpensePlan;
    const b = { ...lamp, id: "expense-a", createdAt: at } as ExpensePlan;
    const c = { ...lamp, id: "expense-0", createdAt: later } as ExpensePlan;
    expect(sortExpensePlans([c, a, b])).toEqual([b, a, c]);
  });

  it("sums exactly per currency, sorted by currency code", () => {
    expect(unwrap(sumDecimalMoney([]))).toEqual([]);
    expect(unwrap(sumDecimalMoney([usd("0.1"), usd("0.2")]))).toEqual([
      usd("0.3"),
    ]);
    const max = "999999999999999.999999";
    expect(
      unwrap(sumDecimalMoney([usd(max), yen("1.50"), usd(max), usd(max)])),
    ).toEqual([yen("1.5"), usd("2999999999999999.999997")]);
    const totals = unwrap(sumDecimalMoney([yen("1")]));
    expect(Object.isFrozen(totals)).toBe(true);
    expect(Object.isFrozen(totals[0])).toBe(true);
  });

  it("rejects invalid amounts", () => {
    expect(sumDecimalMoney([yen("1"), yen("1e3")])).toMatchObject({
      ok: false,
      error: {
        code: "VALIDATION_FAILED",
        details: {
          issues: [expect.objectContaining({ path: [1, "amount"] })],
        },
      },
    });
    expect(sumDecimalMoney([{ amount: "1", currency: "yen" }]).ok).toBe(false);
  });

  it("totals only planned estimates", () => {
    const purchased = unwrap(
      markExpensePurchased(tv, { date: "2026-03-10" }, clock),
    );
    expect(
      unwrap(totalPlannedByCurrency([purchased, oven, chair, pc])),
    ).toEqual([yen("50000"), usd("1200.99")]);
  });

  it("accumulates planned estimates per currency in sorted order", () => {
    const cancelled = unwrap(cancelExpensePlan(desk, clock));
    const result = unwrap(
      cumulativePlannedTotals([tv, oven, cancelled, lamp, chair, pc]),
    );
    expect(
      result.map(({ plan, cumulative }) => [plan.title, cumulative]),
    ).toEqual([
      ["椅子", yen("30000")],
      ["ＰＣ", usd("1200.99")],
      ["ランプ", yen("35000")],
      ["電子レンジ", yen("55000")],
      ["テレビ", yen("135000")],
    ]);
    expect(Object.isFrozen(result)).toBe(true);
    expect(Object.isFrozen(result[0])).toBe(true);
    expect(unwrap(cumulativePlannedTotals([]))).toEqual([]);
  });
});
