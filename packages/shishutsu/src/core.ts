import {
  domainError,
  err,
  type OpContext,
  ok,
  parseWith,
  type Result,
} from "@utakatakyosui/utils-core";
import type { DecimalMoney } from "./decimal.js";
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
  availableFundsFromAssets,
  type PurchaseSuggestion,
  type PurchaseSuggestionReason,
  suggestPurchaseMonths,
  suggestPurchaseMonthsFromAssets,
  type YearMonth,
  YearMonthSchema,
} from "./affordability.js";
export {
  type CumulativeExpense,
  cumulativePlannedTotals,
  sortExpensePlans,
  sumDecimalMoney,
  totalPlannedByCurrency,
} from "./totals.js";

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
  const candidate = { ...next.value, status: to };
  const valid = parseExpensePlan(candidate);
  if (!valid.ok) return valid;
  return parseExpensePlan({ ...candidate, updatedAt: ctx.clock.now() });
}

/**
 * Marks a planned expense as purchased. `amount` defaults to the plan's estimate.
 * The purchase date must not precede the plan's creation date, and the amount must use
 * the estimate currency. Other statuses yield `INVALID_TRANSITION`; invalid purchase
 * details yield `VALIDATION_FAILED` before the clock is read.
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
