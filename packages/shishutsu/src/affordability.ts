import {
  CurrencyCodeSchema,
  ok,
  parseWith,
  type Result,
} from "@utakatakyosui/utils-core";
import { Decimal } from "decimal.js";
import { z } from "zod";
import { DecimalAmountSchema, type DecimalMoney } from "./decimal.js";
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
  cumulative: string,
  funds: AvailableFunds,
): Decimal | null {
  const shortfall = new D(cumulative).minus(funds.balance);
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
 * `funds`, yield `VALIDATION_FAILED`, as do invalid plan estimates. Outputs are frozen.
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
  const cumulative = cumulativePlannedTotals(plans);
  if (!cumulative.ok) return cumulative;

  const fundsByCurrency = new Map(
    checkedFunds.value.map((entry) => [entry.currency, entry]),
  );
  const startIndex = monthIndex(start.value);

  const suggest = (
    plan: ExpensePlan,
    total: DecimalMoney,
  ): Pick<PurchaseSuggestion, "suggestedMonth" | "reason"> => {
    const available = fundsByCurrency.get(total.currency);
    if (available === undefined) {
      return { suggestedMonth: null, reason: "no_funds" };
    }
    const months = monthsNeeded(total.amount, available);
    if (months === null || months.gt(lastMonthIndex - startIndex)) {
      return { suggestedMonth: null, reason: "insufficient_savings" };
    }
    const earliest =
      plan.earliestDate === undefined
        ? startIndex
        : monthIndex(plan.earliestDate.slice(0, 7));
    return {
      suggestedMonth: formatMonth(
        Math.max(startIndex + months.toNumber(), earliest),
      ),
      reason: "affordable",
    };
  };

  return ok(
    Object.freeze(
      cumulative.value.map(({ plan, cumulative: total }) => {
        const { suggestedMonth, reason } = suggest(plan, total);
        const meetsDeadline =
          suggestedMonth === null || plan.deadline === undefined
            ? null
            : suggestedMonth <= plan.deadline.slice(0, 7);
        return Object.freeze({
          plan,
          cumulative: total,
          suggestedMonth,
          reason,
          meetsDeadline,
        });
      }),
    ),
  );
}
