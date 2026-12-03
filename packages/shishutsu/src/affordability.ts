import {
  CurrencyCodeSchema,
  ok,
  parseWith,
  type Result,
} from "@utakatakyosui/utils-core";
import { Decimal } from "decimal.js";
import { z } from "zod";
import { type Asset, AssetSchema } from "./asset.js";
import {
  addDecimalAmounts,
  DecimalAmountSchema,
  type DecimalMoney,
} from "./decimal.js";
import type { ExpensePlan } from "./models.js";
import { cumulativePlannedTotals } from "./totals.js";

/** Module-local configuration; the global `Decimal` settings are never changed. */
const D = Decimal.clone({ precision: 40, rounding: Decimal.ROUND_HALF_EVEN });

/**
 * Validates the funds available in one currency: the current `balance` and the amount
 * saved each month (`monthlySavings`). Both are {@link DecimalAmountSchema} strings.
 * Parsed output is frozen.
 */
export const AvailableFundsSchema = z
  .strictObject({
    currency: CurrencyCodeSchema,
    balance: DecimalAmountSchema,
    monthlySavings: DecimalAmountSchema,
  })
  .readonly();
/** Current balance and monthly savings in one currency. See {@link AvailableFundsSchema}. */
export type AvailableFunds = z.infer<typeof AvailableFundsSchema>;

/** Validates a `YYYY-MM` month with a year of 0000–9999 and a month of 01–12. */
export const YearMonthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
/** A `YYYY-MM` month such as `"2026-04"`. See {@link YearMonthSchema}. */
export type YearMonth = string;

/** Why a {@link PurchaseSuggestion} has its `suggestedMonth`. */
export type PurchaseSuggestionReason =
  | "affordable"
  | "insufficient_savings"
  | "no_funds";

/**
 * A suggested purchase month for one planned expense.
 *
 * - `cumulative`: running total of estimates in the plan's currency, including this plan.
 * - `suggestedMonth`: the first month the cumulative total is covered, or `null`.
 * - `reason`: `"affordable"` when a month was found, `"insufficient_savings"` when savings
 *   never cover it (zero savings, or later than 9999-12), `"no_funds"` when no funds were
 *   given for the currency.
 * - `meetsDeadline`: whether `suggestedMonth` is not after the deadline's month; `null` when
 *   the plan has no deadline or no month was suggested.
 */
export type PurchaseSuggestion = Readonly<{
  plan: ExpensePlan;
  cumulative: DecimalMoney;
  /** Amount still needed at startMonth in the cumulative currency, or null without funds data. */
  shortfall: string | null;
  suggestedMonth: YearMonth | null;
  reason: PurchaseSuggestionReason;
  meetsDeadline: boolean | null;
}>;

const AvailableFundsListSchema = z
  .array(AvailableFundsSchema)
  .readonly()
  .superRefine((funds, ctx) => {
    const seen = new Set<string>();
    funds.forEach(({ currency }, index) => {
      if (seen.has(currency)) {
        ctx.addIssue({
          code: "custom",
          message: `Duplicate funds for currency ${currency}`,
          path: [index, "currency"],
        });
      }
      seen.add(currency);
    });
  });

/** Months from 0000-01, so `"2026-03"` → 2026 * 12 + 2. */
const lastMonthIndex = 9999 * 12 + 11;

function monthIndex(month: YearMonth): number {
  return Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 1;
}

function formatMonth(index: number): YearMonth {
  const year = Math.floor(index / 12);
  const month = (index % 12) + 1;
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}`;
}

/** Whole months of savings needed to cover `cumulative`, or `null` if never. */
function monthsNeeded(
  shortfall: Decimal,
  funds: AvailableFunds,
): Decimal | null {
  if (shortfall.lte(0)) return new D(0);
  const savings = new D(funds.monthlySavings);
  if (savings.isZero()) return null;
  const whole = shortfall.divToInt(savings);
  return shortfall.mod(savings).isZero() ? whole : whole.plus(1);
}

/**
 * Suggests roughly when each `"planned"` expense can be bought from the available funds.
 *
 * @remarks
 * A simple month-granularity estimate. Plans are funded in {@link sortExpensePlans} order
 * (priority, then deadline) using the per-currency running totals from
 * {@link cumulativePlannedTotals}: a plan is affordable once `balance` plus accumulated
 * savings covers its cumulative total. `monthlySavings` arrives once per month starting the
 * month after `startMonth`, so a shortfall covered by `k` months of savings is suggested for
 * `startMonth + k`. A plan whose `earliestDate` month is later is moved to that month.
 * Interest, income variance and spending outside the plans are not modelled, and currencies
 * are never converted.
 *
 * Exact decimal arithmetic is used. Invalid `startMonth` or funds, or duplicate currencies in
 * `funds`, yield `VALIDATION_FAILED`, as do invalid plan estimates. Funds are validated with
 * {@link AvailableFundsSchema}, so totals from {@link availableFundsFromAssets} above its digit
 * limits are rejected; use {@link suggestPurchaseMonthsFromAssets} for registered assets.
 * Outputs are frozen.
 *
 * @param plans - Expense plans; only `"planned"` ones are included in the result.
 * @param funds - At most one entry per currency.
 * @param startMonth - The current month (`YYYY-MM`), supplied by the caller.
 */
export function suggestPurchaseMonths(
  plans: readonly ExpensePlan[],
  funds: readonly AvailableFunds[],
  startMonth: YearMonth,
): Result<readonly PurchaseSuggestion[]> {
  const start = parseWith(YearMonthSchema, startMonth);
  if (!start.ok) return start;
  const checkedFunds = parseWith(AvailableFundsListSchema, funds);
  if (!checkedFunds.ok) return checkedFunds;
  return suggestFromValidatedFunds(plans, checkedFunds.value, start.value);
}

const AssetListSchema = z
  .array(AssetSchema)
  .readonly()
  .superRefine((assets, ctx) => {
    const seen = new Set<Asset["id"]>();
    assets.forEach(({ id }, index) => {
      if (seen.has(id)) {
        ctx.addIssue({
          code: "custom",
          message: "Duplicate asset ID",
          path: [index, "id"],
        });
      }
      seen.add(id);
    });
  });

/**
 * Totals the registered assets that may pay for planned expenses, one entry per currency.
 *
 * @remarks
 * Every asset is validated against {@link AssetSchema}; invalid assets and duplicate
 * IDs yield `VALIDATION_FAILED` with the array index in the issue path. Assets with
 * `usableForPurchases: false` are ignored, so a currency held only in such assets gets no
 * entry. `balance` is the exact sum of the balances and `monthlySavings` the sum of the
 * `monthlyContribution` amounts (`"0"` when none is set). Entries are sorted by currency
 * code, and the list and entries are frozen.
 *
 * Sums may exceed the 15 integer digits of {@link AvailableFundsSchema}, which
 * {@link suggestPurchaseMonths} then rejects. {@link suggestPurchaseMonthsFromAssets} accepts
 * them.
 */
export function availableFundsFromAssets(
  assets: readonly Asset[],
): Result<readonly AvailableFunds[]> {
  const checked = parseWith(AssetListSchema, assets);
  if (!checked.ok) return checked;
  const totals = new Map<string, { balance: string; monthlySavings: string }>();
  for (const asset of checked.value) {
    if (!asset.usableForPurchases) continue;
    const { currency } = asset.balance;
    const current = totals.get(currency) ?? {
      balance: "0",
      monthlySavings: "0",
    };
    totals.set(currency, {
      balance: addDecimalAmounts(current.balance, asset.balance.amount),
      monthlySavings: addDecimalAmounts(
        current.monthlySavings,
        asset.monthlyContribution?.amount ?? "0",
      ),
    });
  }
  return ok(
    Object.freeze(
      [...totals]
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([currency, total]) => Object.freeze({ currency, ...total })),
    ),
  );
}

/**
 * Suggests purchase months from registered assets: {@link availableFundsFromAssets}
 * followed by the same estimate as {@link suggestPurchaseMonths}.
 *
 * @remarks
 * Invalid `startMonth`, assets or plan estimates yield `VALIDATION_FAILED`. Per-currency
 * totals of assets are used as they are, even when they exceed the digit limits of
 * {@link AvailableFundsSchema}. Outputs are frozen.
 *
 * @param plans - Expense plans; only `"planned"` ones are included in the result.
 * @param assets - Registered assets; those with `usableForPurchases: false` are ignored.
 * @param startMonth - The current month (`YYYY-MM`), supplied by the caller.
 */
export function suggestPurchaseMonthsFromAssets(
  plans: readonly ExpensePlan[],
  assets: readonly Asset[],
  startMonth: YearMonth,
): Result<readonly PurchaseSuggestion[]> {
  const start = parseWith(YearMonthSchema, startMonth);
  if (!start.ok) return start;
  const funds = availableFundsFromAssets(assets);
  if (!funds.ok) return funds;
  return suggestFromValidatedFunds(plans, funds.value, start.value);
}

/**
 * Shared estimate for already validated funds. Fund amounts are canonical decimal strings
 * but may exceed the schema's digit limits.
 */
function suggestFromValidatedFunds(
  plans: readonly ExpensePlan[],
  funds: readonly AvailableFunds[],
  startMonth: YearMonth,
): Result<readonly PurchaseSuggestion[]> {
  const cumulative = cumulativePlannedTotals(plans);
  if (!cumulative.ok) return cumulative;

  const fundsByCurrency = new Map(
    funds.map((entry) => [entry.currency, entry]),
  );
  const startIndex = monthIndex(startMonth);

  const suggest = (
    plan: ExpensePlan,
    total: DecimalMoney,
  ): Pick<PurchaseSuggestion, "suggestedMonth" | "reason" | "shortfall"> => {
    const available = fundsByCurrency.get(total.currency);
    if (available === undefined) {
      return { suggestedMonth: null, reason: "no_funds", shortfall: null };
    }
    const gap = D.max(0, new D(total.amount).minus(available.balance));
    const shortfall = gap.toFixed();
    const months = monthsNeeded(gap, available);
    if (months === null || months.gt(lastMonthIndex - startIndex)) {
      return {
        suggestedMonth: null,
        reason: "insufficient_savings",
        shortfall,
      };
    }
    const earliest =
      plan.earliestDate === undefined
        ? startIndex
        : monthIndex(plan.earliestDate.slice(0, 7));
    return {
      suggestedMonth: formatMonth(
        Math.max(startIndex + months.toNumber(), earliest),
      ),
      shortfall,
      reason: "affordable",
    };
  };

  return ok(
    Object.freeze(
      cumulative.value.map(({ plan, cumulative: total }) => {
        const { suggestedMonth, reason, shortfall } = suggest(plan, total);
        const meetsDeadline =
          suggestedMonth === null || plan.deadline === undefined
            ? null
            : suggestedMonth <= plan.deadline.slice(0, 7);
        return Object.freeze({
          plan,
          cumulative: total,
          shortfall,
          suggestedMonth,
          reason,
          meetsDeadline,
        });
      }),
    ),
  );
}
