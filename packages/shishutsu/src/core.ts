import {
  domainError,
  err,
  type OpContext,
  ok,
  parseWith,
  type Result,
} from "@utakatakyosui/utils-core";
import { z } from "zod";
import {
  addDecimalAmounts,
  type DecimalMoney,
  DecimalMoneySchema,
} from "./decimal.js";
import {
  type ExpensePlan,
  type ExpensePlanStatus,
  type ExpensePriority,
  PurchaseRecordSchema,
  parseExpensePlan,
} from "./models.js";

export {
  createInMemoryRepository,
  getOrError,
  persist,
  type Repository,
} from "@utakatakyosui/utils-core";
export {
  type AvailableFunds,
  AvailableFundsSchema,
  type PurchaseSuggestion,
  type PurchaseSuggestionReason,
  suggestPurchaseMonths,
  type YearMonth,
  YearMonthSchema,
} from "./affordability.js";

function transition(
  plan: ExpensePlan,
  from: readonly ExpensePlanStatus[],
  to: ExpensePlanStatus,
  build: (plan: ExpensePlan) => Result<Record<string, unknown>>,
  ctx: Pick<OpContext, "clock">,
): Result<ExpensePlan> {
  const checked = parseExpensePlan(plan);
  if (!checked.ok) return checked;
  if (!from.includes(plan.status)) {
    return err(
      domainError(
        "INVALID_TRANSITION",
        `Cannot change ${plan.status} to ${to}`,
        { from: plan.status, to },
      ),
    );
  }
  const next = build(checked.value);
  if (!next.ok) return next;
  return parseExpensePlan({
    ...next.value,
    status: to,
    updatedAt: ctx.clock.now(),
  });
}

/**
 * Marks a planned expense as purchased. `amount` defaults to the plan's estimate.
 * Other statuses yield `INVALID_TRANSITION`; an invalid purchase yields `VALIDATION_FAILED`.
 */
export function markExpensePurchased(
  plan: ExpensePlan,
  purchase: Readonly<{ date: string; amount?: DecimalMoney | undefined }>,
  ctx: Pick<OpContext, "clock">,
): Result<ExpensePlan> {
  return transition(
    plan,
    ["planned"],
    "purchased",
    (current) => {
      const record = parseWith(PurchaseRecordSchema, {
        date: purchase.date,
        amount: purchase.amount ?? current.estimate,
      });
      return record.ok ? ok({ ...current, purchase: record.value }) : record;
    },
    ctx,
  );
}

/** Cancels a planned expense. Other statuses yield `INVALID_TRANSITION`. */
export function cancelExpensePlan(
  plan: ExpensePlan,
  ctx: Pick<OpContext, "clock">,
): Result<ExpensePlan> {
  return transition(
    plan,
    ["planned"],
    "cancelled",
    (current) => ok({ ...current }),
    ctx,
  );
}

/** Returns a purchased or cancelled expense to `"planned"`, removing its purchase record. */
export function reopenExpensePlan(
  plan: ExpensePlan,
  ctx: Pick<OpContext, "clock">,
): Result<ExpensePlan> {
  return transition(
    plan,
    ["purchased", "cancelled"],
    "planned",
    ({ purchase: _purchase, ...rest }) => ok(rest),
    ctx,
  );
}

export type ExpensePlanFilter = Readonly<{
  status?: ExpensePlanStatus;
  priority?: ExpensePriority;
  category?: string;
  currency?: string;
  query?: string;
}>;

/** Exact matches on each given field; `query` searches title, category and notes. Keeps input order. */
export function filterExpensePlans(
  plans: readonly ExpensePlan[],
  filter: ExpensePlanFilter = {},
): ExpensePlan[] {
  const query = filter.query?.normalize("NFKC").toLowerCase().trim();
  return plans.filter(
    (plan) =>
      (filter.status === undefined || plan.status === filter.status) &&
      (filter.priority === undefined || plan.priority === filter.priority) &&
      (filter.category === undefined || plan.category === filter.category) &&
      (filter.currency === undefined ||
        plan.estimate.currency === filter.currency) &&
      (!query ||
        `${plan.title} ${plan.category ?? ""} ${plan.notes ?? ""}`
          .normalize("NFKC")
          .toLowerCase()
          .includes(query)),
  );
}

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
