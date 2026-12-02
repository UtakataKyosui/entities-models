import { ok, parseWith, type Result } from "@utakatakyosui/utils-core";
import { z } from "zod";
import {
  addDecimalAmounts,
  type DecimalMoney,
  DecimalMoneySchema,
} from "./decimal.js";
import type { ExpensePlan, ExpensePriority } from "./models.js";

const priorityRank: Readonly<Record<ExpensePriority, number>> = {
  high: 0,
  medium: 1,
  low: 2,
};

function compareStrings(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Orders missing values first, or last when `missingLast` is set. */
function compareOptional(
  a: string | undefined,
  b: string | undefined,
  missingLast: boolean,
): number {
  if (a === undefined || b === undefined) {
    if (a === b) return 0;
    return (a === undefined) === missingLast ? 1 : -1;
  }
  return compareStrings(a, b);
}

/**
 * Returns a new array ordered by priority (high first), deadline (none last),
 * earliestDate (none first), createdAt and id.
 */
export function sortExpensePlans(plans: readonly ExpensePlan[]): ExpensePlan[] {
  return [...plans].sort(
    (a, b) =>
      priorityRank[a.priority] - priorityRank[b.priority] ||
      compareOptional(a.deadline, b.deadline, true) ||
      compareOptional(a.earliestDate, b.earliestDate, false) ||
      compareStrings(a.createdAt, b.createdAt) ||
      compareStrings(a.id, b.id),
  );
}

const DecimalMoneyListSchema = z.array(DecimalMoneySchema).readonly();

/**
 * Sums amounts exactly, returning one frozen total per currency sorted by currency code.
 * Invalid entries yield `VALIDATION_FAILED`. Totals may exceed the schema's digit limits.
 */
export function sumDecimalMoney(
  amounts: readonly DecimalMoney[],
): Result<readonly DecimalMoney[]> {
  const checked = parseWith(DecimalMoneyListSchema, amounts);
  if (!checked.ok) return checked;
  const totals = new Map<string, string>();
  for (const { amount, currency } of checked.value) {
    totals.set(
      currency,
      addDecimalAmounts(totals.get(currency) ?? "0", amount),
    );
  }
  return ok(
    Object.freeze(
      [...totals]
        .sort(([a], [b]) => compareStrings(a, b))
        .map(([currency, amount]) => Object.freeze({ amount, currency })),
    ),
  );
}

/** Sums the estimates of `"planned"` expenses per currency. See {@link sumDecimalMoney}. */
export function totalPlannedByCurrency(
  plans: readonly ExpensePlan[],
): Result<readonly DecimalMoney[]> {
  return sumDecimalMoney(
    plans
      .filter((plan) => plan.status === "planned")
      .map((plan) => plan.estimate),
  );
}

export interface CumulativeExpense {
  readonly plan: ExpensePlan;
  readonly cumulative: DecimalMoney;
}

/**
 * Lists `"planned"` expenses in {@link sortExpensePlans} order, each with the running
 * total of estimates in its currency. Invalid estimates yield `VALIDATION_FAILED`.
 */
export function cumulativePlannedTotals(
  plans: readonly ExpensePlan[],
): Result<readonly CumulativeExpense[]> {
  const planned = sortExpensePlans(
    plans.filter((plan) => plan.status === "planned"),
  );
  const checked = parseWith(
    DecimalMoneyListSchema,
    planned.map((plan) => plan.estimate),
  );
  if (!checked.ok) return checked;
  const running = new Map<string, string>();
  const result = planned.map((plan, index) => {
    const { amount, currency } = checked.value[index] as DecimalMoney;
    const cumulative = addDecimalAmounts(running.get(currency) ?? "0", amount);
    running.set(currency, cumulative);
    return Object.freeze({
      plan,
      cumulative: Object.freeze({ amount: cumulative, currency }),
    });
  });
  return ok(Object.freeze(result));
}
