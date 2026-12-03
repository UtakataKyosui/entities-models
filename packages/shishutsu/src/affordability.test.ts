import { describe, expect, it } from "vitest";
import {
  type AvailableFunds,
  AvailableFundsSchema,
  availableFundsFromAssets,
  suggestPurchaseMonths,
  suggestPurchaseMonthsFromAssets,
  YearMonthSchema,
} from "./affordability.js";
import { type Asset, type CreateAssetInput, createAsset } from "./asset.js";
import { cancelExpensePlan, markExpensePurchased } from "./core.js";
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
const clock = { clock: fixedClock(at) };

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
const jpyFunds = (balance: string, monthlySavings: string): AvailableFunds => ({
  currency: "JPY",
  balance,
  monthlySavings,
});

function suggest(
  list: readonly ExpensePlan[],
  funds: readonly AvailableFunds[],
  startMonth: string,
) {
  return unwrap(suggestPurchaseMonths(list, funds, startMonth)).map(
    ({ plan, cumulative, suggestedMonth, reason, meetsDeadline }) => ({
      title: plan.title,
      cumulative,
      suggestedMonth,
      reason,
      meetsDeadline,
    }),
  );
}

describe("schemas", () => {
  it("validates YYYY-MM months", () => {
    for (const month of ["0000-01", "2026-12", "9999-12"]) {
      expect(YearMonthSchema.safeParse(month).success).toBe(true);
    }
    for (const month of [
      "2026-13",
      "2026-00",
      "2026-1",
      "26-01",
      "2026-01-01",
    ]) {
      expect(YearMonthSchema.safeParse(month).success).toBe(false);
    }
  });

  it("normalizes and freezes available funds", () => {
    const funds = AvailableFundsSchema.parse({
      currency: "JPY",
      balance: "1000.50",
      monthlySavings: "0",
    });
    expect(funds).toEqual({
      currency: "JPY",
      balance: "1000.5",
      monthlySavings: "0",
    });
    expect(Object.isFrozen(funds)).toBe(true);
    expect(AvailableFundsSchema.safeParse({ ...funds, extra: 1 }).success).toBe(
      false,
    );
  });
});

describe("suggestPurchaseMonths", () => {
  it("suggests the start month when the balance already covers the plan", () => {
    const list = plans({ title: "冷蔵庫", estimate: yen("98000") });
    expect(suggest(list, [jpyFunds("100000", "0")], "2026-04")).toEqual([
      {
        title: "冷蔵庫",
        cumulative: yen("98000"),
        suggestedMonth: "2026-04",
        reason: "affordable",
        meetsDeadline: null,
      },
    ]);
  });

  it("funds plans in order from cumulative totals with whole months of savings", () => {
    const list = plans(
      { title: "掃除機", estimate: yen("30000"), priority: "low" },
      { title: "冷蔵庫", estimate: yen("100000"), priority: "high" },
      { title: "電子レンジ", estimate: yen("20000"), priority: "medium" },
    );
    // Shortfalls: 10000 → 4 months, 30000 → 10 months, 60000 → 20 months.
    expect(
      suggest(list, [jpyFunds("90000", "3000")], "2026-11").map(
        ({ title, cumulative, suggestedMonth }) => [
          title,
          cumulative.amount,
          suggestedMonth,
        ],
      ),
    ).toEqual([
      ["冷蔵庫", "100000", "2027-03"],
      ["電子レンジ", "120000", "2027-09"],
      ["掃除機", "150000", "2028-07"],
    ]);
  });

  it("does not suggest a month before earliestDate", () => {
    const list = plans({
      title: "冷蔵庫",
      estimate: yen("1000"),
      earliestDate: "2026-08-20",
    });
    expect(suggest(list, [jpyFunds("5000", "0")], "2026-04")).toMatchObject([
      { suggestedMonth: "2026-08", reason: "affordable" },
    ]);
    expect(suggest(list, [jpyFunds("5000", "0")], "2026-10")).toMatchObject([
      { suggestedMonth: "2026-10" },
    ]);
  });

  it("reports whether the deadline month is met", () => {
    const list = plans(
      { title: "冷蔵庫", estimate: yen("10000"), deadline: "2026-06-01" },
      { title: "洗濯機", estimate: yen("10000"), deadline: "2026-06-30" },
    );
    // Cumulative 10000 → 5 months, 2026-06 (on time); 20000 → 15 months, 2027-04 (late).
    expect(
      suggest(list, [jpyFunds("5000", "1000")], "2026-01").map(
        ({ suggestedMonth, meetsDeadline }) => [suggestedMonth, meetsDeadline],
      ),
    ).toEqual([
      ["2026-06", true],
      ["2027-04", false],
    ]);
  });

  it("reports insufficient savings when savings are zero or run past 9999-12", () => {
    const list = plans({
      title: "家",
      estimate: yen("100000"),
      deadline: "2026-12-31",
    });
    expect(suggest(list, [jpyFunds("0", "0")], "2026-04")).toMatchObject([
      {
        suggestedMonth: null,
        reason: "insufficient_savings",
        meetsDeadline: null,
      },
    ]);
    expect(suggest(list, [jpyFunds("0", "100000")], "9999-11")).toMatchObject([
      { suggestedMonth: "9999-12", reason: "affordable" },
    ]);
    expect(suggest(list, [jpyFunds("0", "50000")], "9999-11")).toMatchObject([
      { suggestedMonth: null, reason: "insufficient_savings" },
    ]);
  });

  it("handles currencies independently and reports missing funds", () => {
    const list = plans(
      { title: "冷蔵庫", estimate: yen("10000"), priority: "high" },
      { title: "本", estimate: usd("30"), priority: "high" },
      { title: "時計", estimate: yen("5000"), deadline: "2026-05-31" },
      { title: "傘", estimate: { amount: "20", currency: "EUR" } },
    );
    expect(
      suggest(
        list,
        [
          jpyFunds("10000", "1000"),
          { currency: "USD", balance: "10", monthlySavings: "10" },
        ],
        "2026-04",
      ).map(({ title, cumulative, suggestedMonth, reason, meetsDeadline }) => [
        title,
        cumulative.amount,
        suggestedMonth,
        reason,
        meetsDeadline,
      ]),
    ).toEqual([
      ["冷蔵庫", "10000", "2026-04", "affordable", null],
      ["本", "30", "2026-06", "affordable", null],
      ["時計", "15000", "2026-09", "affordable", false],
      ["傘", "20", null, "no_funds", null],
    ]);
  });

  it("uses exact decimal arithmetic", () => {
    const list = plans({ title: "切手", estimate: usd("0.3") });
    const funds = [{ currency: "USD", balance: "0.1", monthlySavings: "0.2" }];
    expect(suggest(list, funds, "2026-04")).toMatchObject([
      { suggestedMonth: "2026-05" },
    ]);
    expect(
      suggest(
        plans({ title: "切手", estimate: usd("0.300001") }),
        funds,
        "2026-04",
      ),
    ).toMatchObject([{ suggestedMonth: "2026-06" }]);
  });

  it("excludes purchased and cancelled plans", () => {
    const [kept, bought, dropped] = plans(
      { title: "冷蔵庫", estimate: yen("1000") },
      { title: "洗濯機", estimate: yen("1000") },
      { title: "掃除機", estimate: yen("1000") },
    ) as [ExpensePlan, ExpensePlan, ExpensePlan];
    const list = [
      kept,
      unwrap(markExpensePurchased(bought, { date: "2026-03-10" }, clock)),
      unwrap(cancelExpensePlan(dropped, clock)),
    ];
    expect(suggest(list, [jpyFunds("1000", "0")], "2026-04")).toEqual([
      {
        title: "冷蔵庫",
        cumulative: yen("1000"),
        suggestedMonth: "2026-04",
        reason: "affordable",
        meetsDeadline: null,
      },
    ]);
  });

  it("rejects an invalid start month, funds or duplicate currencies", () => {
    const list = plans({ title: "冷蔵庫", estimate: yen("1000") });
    const funds = [jpyFunds("0", "100")];
    for (const month of ["2026-13", "2026-1"]) {
      expect(suggestPurchaseMonths(list, funds, month)).toMatchObject({
        ok: false,
        error: { code: "VALIDATION_FAILED" },
      });
    }
    expect(
      suggestPurchaseMonths(list, [jpyFunds("-1", "100")], "2026-04"),
    ).toMatchObject({ ok: false, error: { code: "VALIDATION_FAILED" } });
    expect(
      suggestPurchaseMonths(list, [...funds, jpyFunds("5", "5")], "2026-04"),
    ).toMatchObject({ ok: false, error: { code: "VALIDATION_FAILED" } });
  });

  it("propagates invalid plan estimates", () => {
    const [plan] = plans({ title: "冷蔵庫", estimate: yen("1000") }) as [
      ExpensePlan,
    ];
    const broken = { ...plan, estimate: yen("1e3") } as ExpensePlan;
    expect(
      suggestPurchaseMonths([broken], [jpyFunds("0", "100")], "2026-04"),
    ).toMatchObject({ ok: false, error: { code: "VALIDATION_FAILED" } });
  });

  it("returns frozen results and an empty list for no plans", () => {
    const list = plans({ title: "冷蔵庫", estimate: yen("1000") });
    const result = unwrap(
      suggestPurchaseMonths(list, [jpyFunds("0", "100")], "2026-04"),
    );
    expect(Object.isFrozen(result)).toBe(true);
    expect(Object.isFrozen(result[0])).toBe(true);
    expect(Object.isFrozen(result[0]?.cumulative)).toBe(true);
    expect(suggestPurchaseMonths([], [], "2026-04")).toEqual({
      ok: true,
      value: [],
    });
  });
});

function assets(...inputs: CreateAssetInput[]): Asset[] {
  const ctx = { clock: fixedClock(at), ids: sequentialIdGenerator("asset") };
  return inputs.map((input) => unwrap(createAsset(input, ctx)));
}

describe("availableFundsFromAssets", () => {
  it("rejects duplicate asset IDs before aggregating their balances", () => {
    const [account] = assets({
      name: "普通預金",
      kind: "bank",
      balance: yen("50000"),
    }) as [Asset];
    const repeated = [account, account];
    const expected = {
      ok: false,
      error: {
        code: "VALIDATION_FAILED",
        details: { issues: [expect.objectContaining({ path: [1, "id"] })] },
      },
    };
    expect(availableFundsFromAssets(repeated)).toMatchObject(expected);
    expect(
      suggestPurchaseMonthsFromAssets(
        plans({ title: "冷蔵庫", estimate: yen("80000") }),
        repeated,
        "2026-04",
      ),
    ).toMatchObject(expected);
  });

  it("sums usable assets per currency, sorted by currency code", () => {
    const list = assets(
      {
        name: "普通預金",
        kind: "bank",
        balance: usd("100.25"),
        monthlyContribution: usd("10.1"),
      },
      {
        name: "財布",
        kind: "cash",
        balance: yen("12000"),
      },
      {
        name: "積立口座",
        kind: "bank",
        balance: yen("300000"),
        monthlyContribution: yen("20000"),
      },
      {
        name: "証券口座",
        kind: "investment",
        balance: usd("0.15"),
        monthlyContribution: usd("0.2"),
      },
    );
    const funds = unwrap(availableFundsFromAssets(list));
    expect(funds).toEqual([
      { currency: "JPY", balance: "312000", monthlySavings: "20000" },
      { currency: "USD", balance: "100.4", monthlySavings: "10.3" },
    ]);
    expect(Object.isFrozen(funds)).toBe(true);
    expect(Object.isFrozen(funds[0])).toBe(true);
  });

  it("ignores assets not usable for purchases", () => {
    const list = assets(
      { name: "財布", kind: "cash", balance: yen("5000") },
      {
        name: "生活防衛資金",
        kind: "bank",
        balance: yen("1000000"),
        monthlyContribution: yen("10000"),
        usableForPurchases: false,
      },
      {
        name: "外貨預金",
        kind: "bank",
        balance: usd("300"),
        usableForPurchases: false,
      },
    );
    expect(unwrap(availableFundsFromAssets(list))).toEqual([
      { currency: "JPY", balance: "5000", monthlySavings: "0" },
    ]);
  });

  it("reports zero savings when no asset has a contribution", () => {
    const list = assets(
      { name: "財布", kind: "cash", balance: yen("1000") },
      { name: "へそくり", kind: "other", balance: yen("2000") },
    );
    expect(unwrap(availableFundsFromAssets(list))).toEqual([
      { currency: "JPY", balance: "3000", monthlySavings: "0" },
    ]);
    expect(availableFundsFromAssets([])).toEqual({ ok: true, value: [] });
  });

  it("rejects invalid assets with their index in the issue path", () => {
    const [asset] = assets({
      name: "財布",
      kind: "cash",
      balance: yen("1"),
    }) as [Asset];
    const broken = {
      ...asset,
      id: "asset-2",
      monthlyContribution: usd("1"),
    } as Asset;
    expect(availableFundsFromAssets([asset, broken])).toMatchObject({
      ok: false,
      error: {
        code: "VALIDATION_FAILED",
        details: {
          issues: [
            expect.objectContaining({
              path: [1, "monthlyContribution", "currency"],
            }),
          ],
        },
      },
    });
  });
});

describe("suggestPurchaseMonthsFromAssets", () => {
  it("suggests months from registered assets, including deadlines and missing funds", () => {
    const list = plans(
      { title: "冷蔵庫", estimate: yen("100000"), priority: "high" },
      {
        title: "洗濯機",
        estimate: yen("60000"),
        deadline: "2026-08-31",
      },
      { title: "本", estimate: usd("30") },
    );
    const registered = assets(
      { name: "財布", kind: "cash", balance: yen("20000") },
      {
        name: "普通預金",
        kind: "bank",
        balance: yen("70000"),
        monthlyContribution: yen("15000"),
      },
      {
        name: "積立",
        kind: "investment",
        balance: yen("0"),
        monthlyContribution: yen("5000"),
      },
      {
        name: "生活防衛資金",
        kind: "bank",
        balance: yen("1000000"),
        usableForPurchases: false,
      },
      {
        name: "外貨預金",
        kind: "bank",
        balance: usd("500"),
        usableForPurchases: false,
      },
    );
    // Funds: 90000 + 20000/month. Shortfalls: 10000 → 1 month, 70000 → 4 months.
    const result = unwrap(
      suggestPurchaseMonthsFromAssets(list, registered, "2026-04"),
    );
    expect(
      result.map(
        ({ plan, cumulative, suggestedMonth, reason, meetsDeadline }) => [
          plan.title,
          cumulative.amount,
          suggestedMonth,
          reason,
          meetsDeadline,
        ],
      ),
    ).toEqual([
      ["冷蔵庫", "100000", "2026-05", "affordable", null],
      ["洗濯機", "160000", "2026-08", "affordable", true],
      ["本", "30", null, "no_funds", null],
    ]);
    expect(Object.isFrozen(result)).toBe(true);
    expect(
      suggestPurchaseMonthsFromAssets(list, registered, "2026-04"),
    ).toEqual(
      suggestPurchaseMonths(
        list,
        unwrap(availableFundsFromAssets(registered)),
        "2026-04",
      ),
    );
  });

  it("uses exact decimal sums of assets", () => {
    const list = plans({ title: "切手", estimate: usd("0.6") });
    const registered = assets(
      {
        name: "A",
        kind: "cash",
        balance: usd("0.1"),
        monthlyContribution: usd("0.1"),
      },
      {
        name: "B",
        kind: "bank",
        balance: usd("0.2"),
        monthlyContribution: usd("0.2"),
      },
    );
    // Shortfall 0.3 ÷ savings 0.3 → exactly 1 month.
    expect(
      unwrap(suggestPurchaseMonthsFromAssets(list, registered, "2026-04")),
    ).toMatchObject([{ suggestedMonth: "2026-05", reason: "affordable" }]);
  });

  it("accepts totals above the AvailableFundsSchema digit limits", () => {
    const list = plans({ title: "島", estimate: yen("999999999999999") });
    const registered = assets(
      {
        name: "A",
        kind: "bank",
        balance: yen("999999999999999.5"),
        monthlyContribution: yen("999999999999999"),
      },
      {
        name: "B",
        kind: "investment",
        balance: yen("999999999999999.5"),
        monthlyContribution: yen("999999999999999"),
      },
    );
    const funds = unwrap(availableFundsFromAssets(registered));
    expect(funds).toEqual([
      {
        currency: "JPY",
        balance: "1999999999999999",
        monthlySavings: "1999999999999998",
      },
    ]);
    expect(suggestPurchaseMonths(list, funds, "2026-04")).toMatchObject({
      ok: false,
      error: { code: "VALIDATION_FAILED" },
    });
    expect(
      unwrap(suggestPurchaseMonthsFromAssets(list, registered, "2026-04")),
    ).toMatchObject([{ suggestedMonth: "2026-04", reason: "affordable" }]);

    const bigger = plans(
      { title: "島", estimate: yen("999999999999999"), priority: "high" },
      { title: "船", estimate: yen("999999999999999") },
      { title: "城", estimate: yen("999999999999999") },
    );
    // Cumulative 2999999999999997 − balance 1999999999999999 → 1 month of savings.
    expect(
      unwrap(
        suggestPurchaseMonthsFromAssets(bigger, registered, "2026-04"),
      ).map(({ suggestedMonth }) => suggestedMonth),
    ).toEqual(["2026-04", "2026-04", "2026-05"]);
  });

  it("rejects an invalid start month or invalid assets", () => {
    const list = plans({ title: "冷蔵庫", estimate: yen("1000") });
    const registered = assets({
      name: "財布",
      kind: "cash",
      balance: yen("1"),
    });
    expect(
      suggestPurchaseMonthsFromAssets(list, registered, "2026-13"),
    ).toMatchObject({ ok: false, error: { code: "VALIDATION_FAILED" } });
    expect(
      suggestPurchaseMonthsFromAssets(
        list,
        [{ ...registered[0], balance: yen("-1") } as Asset],
        "2026-04",
      ),
    ).toMatchObject({ ok: false, error: { code: "VALIDATION_FAILED" } });
  });
});
