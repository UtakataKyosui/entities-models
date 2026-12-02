import {
  domainError,
  err,
  IsoDateSchema,
  type OpContext,
  parseWith,
  type Result,
  TimestampSchema,
} from "@utakatakyosui/utils-core";
import { z } from "zod";
import { type DecimalMoney, DecimalMoneySchema } from "./decimal.js";

export {
  type Clock,
  type DomainError,
  defaultContext,
  fixedClock,
  type IdGenerator,
  type OpContext,
  type Result,
  sequentialIdGenerator,
} from "@utakatakyosui/utils-core";
export {
  compareDecimalAmounts,
  type DecimalAmount,
  DecimalAmountSchema,
  type DecimalMoney,
  DecimalMoneySchema,
} from "./decimal.js";

/** Validates a non-empty string and brands the result as an {@link ExpensePlanId}. */
export const ExpensePlanIdSchema = z.string().min(1).brand<"ExpensePlanId">();
/** A planned expense identifier. Its JSON representation is a non-empty string. */
export type ExpensePlanId = z.infer<typeof ExpensePlanIdSchema>;
export const ExpensePrioritySchema = z.enum(["high", "medium", "low"]);
export type ExpensePriority = z.infer<typeof ExpensePrioritySchema>;
export const ExpensePlanStatusSchema = z.enum([
  "planned",
  "purchased",
  "cancelled",
]);
export type ExpensePlanStatus = z.infer<typeof ExpensePlanStatusSchema>;

/** The actual purchase date and paid amount. Parsed output is frozen. */
export const PurchaseRecordSchema = z
  .strictObject({ date: IsoDateSchema, amount: DecimalMoneySchema })
  .readonly();
export type PurchaseRecord = z.infer<typeof PurchaseRecordSchema>;

const labelSchema = z.string().trim().min(1).max(200);
const expensePlanFields = z.strictObject({
  title: labelSchema,
  category: labelSchema.exactOptional(),
  notes: z.string().max(2000).exactOptional(),
  estimate: DecimalMoneySchema,
  priority: ExpensePrioritySchema,
  earliestDate: IsoDateSchema.exactOptional(),
  deadline: IsoDateSchema.exactOptional(),
});

type DateWindow = Readonly<{ earliestDate?: string; deadline?: string }>;
const datesInOrder = (plan: DateWindow) =>
  plan.earliestDate === undefined ||
  plan.deadline === undefined ||
  plan.earliestDate <= plan.deadline;
const datesInOrderIssue = {
  message: "deadline must not be before earliestDate",
  path: ["deadline"],
};
const createFields = expensePlanFields.refine(datesInOrder, datesInOrderIssue);

/**
 * Validates a complete {@link ExpensePlan} record. Parsed records are frozen.
 *
 * @remarks
 * `earliestDate` must not be after `deadline`. `purchase` is present exactly when
 * `status` is `"purchased"`.
 */
export const ExpensePlanSchema = expensePlanFields
  .extend({
    id: ExpensePlanIdSchema,
    status: ExpensePlanStatusSchema,
    purchase: PurchaseRecordSchema.exactOptional(),
    createdAt: TimestampSchema,
    updatedAt: TimestampSchema,
  })
  .refine(datesInOrder, datesInOrderIssue)
  .refine(
    (plan) => (plan.status === "purchased") === (plan.purchase !== undefined),
    {
      message: "purchase must be present exactly when status is purchased",
      path: ["purchase"],
    },
  )
  .readonly();
/** A validated planned expense. See {@link ExpensePlanSchema} for field constraints. */
export type ExpensePlan = z.infer<typeof ExpensePlanSchema>;

/** Creation input for {@link createExpensePlan}. `priority` defaults to `"medium"`. */
export type CreateExpensePlanInput = Readonly<
  Omit<z.input<typeof expensePlanFields>, "priority"> & {
    priority?: ExpensePriority;
  }
>;

/** Validates external data against {@link ExpensePlanSchema}. */
export function parseExpensePlan(input: unknown): Result<ExpensePlan> {
  return parseWith(ExpensePlanSchema, input);
}

/**
 * Creates a planned expense. Invalid input returns `VALIDATION_FAILED` before
 * the injected ID source or clock is called. No data is saved.
 */
export function createExpensePlan(
  input: CreateExpensePlanInput,
  ctx: OpContext,
): Result<ExpensePlan> {
  const checked = parseWith(createFields, {
    ...input,
    priority: input.priority ?? "medium",
  });
  if (!checked.ok) return checked;

  const id = ctx.ids.generate();
  const now = ctx.clock.now();
  return parseExpensePlan({
    ...checked.value,
    id,
    status: "planned",
    createdAt: now,
    updatedAt: now,
  });
}

/**
 * Update input for {@link updateExpensePlan}. Omit a key or pass `undefined` to keep
 * its value. Use `null` to clear `category`, `notes`, `earliestDate`, or `deadline`.
 */
export type ExpensePlanPatch = Readonly<{
  title?: string | undefined;
  priority?: ExpensePriority | undefined;
  estimate?: DecimalMoney | undefined;
  category?: string | null | undefined;
  notes?: string | null | undefined;
  earliestDate?: string | null | undefined;
  deadline?: string | null | undefined;
}>;

const patchKeys = expensePlanFields.keyof().options;

/**
 * Returns an updated planned expense. Only `"planned"` records can be edited;
 * others yield `INVALID_TRANSITION`. The clock is read after validation.
 */
export function updateExpensePlan(
  plan: ExpensePlan,
  patch: ExpensePlanPatch,
  ctx: Pick<OpContext, "clock">,
): Result<ExpensePlan> {
  const current = parseExpensePlan(plan);
  if (!current.ok) return current;
  if (plan.status !== "planned") {
    return err(
      domainError(
        "INVALID_TRANSITION",
        `Cannot update a ${plan.status} expense plan`,
        { from: plan.status },
      ),
    );
  }

  const candidate: Record<string, unknown> = { ...plan };
  for (const key of patchKeys) {
    if (!Object.hasOwn(patch, key)) continue;
    const value = patch[key];
    if (value === null) delete candidate[key];
    else if (value !== undefined) candidate[key] = value;
  }

  const checked = parseExpensePlan(candidate);
  if (!checked.ok) return checked;
  return parseExpensePlan({ ...checked.value, updatedAt: ctx.clock.now() });
}
