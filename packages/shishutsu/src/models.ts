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
  type Asset,
  type AssetId,
  AssetIdSchema,
  type AssetKind,
  AssetKindSchema,
  type AssetPatch,
  AssetSchema,
  type CreateAssetInput,
  createAsset,
  parseAsset,
  updateAsset,
} from "./asset.js";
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
 * Required fields are `id`, `title`, `estimate`, `priority`, `status`, `createdAt`, and `updatedAt`.
 * The ID is a non-empty string. Timestamps use UTC with a `Z` suffix and exactly three
 * fractional digits. `title` and `category` are trimmed labels of 1–200 characters. Notes
 * preserve whitespace and allow up to 2000 characters. `earliestDate`, `deadline`, and
 * `purchase.date` are `YYYY-MM-DD` dates, and `earliestDate` must not be after `deadline`.
 * Amounts are {@link DecimalMoney} values whose `amount` is a decimal string, normalized to
 * its canonical form. `purchase` is present exactly when `status` is `"purchased"`.
 * Omit unset optional fields; unknown keys are rejected.
 *
 * Match these constraints in OpenAPI response schemas that expose the plan directly, with
 * amounts as strings. Use {@link CreateExpensePlanInput} and {@link ExpensePlanPatch} to model
 * the corresponding request bodies.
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
  .refine(
    (plan) =>
      plan.purchase === undefined ||
      plan.purchase.amount.currency === plan.estimate.currency,
    {
      message: "purchase amount must use the estimate currency",
      path: ["purchase", "amount", "currency"],
    },
  )
  .refine(
    (plan) =>
      plan.purchase === undefined ||
      plan.purchase.date >= plan.createdAt.slice(0, 10),
    {
      message: "purchase date must not be before createdAt",
      path: ["purchase", "date"],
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

/**
 * Validates external data against {@link ExpensePlanSchema}.
 *
 * @remarks
 * Map API payloads and Drizzle rows to the plan shape first. Rename keys as needed, convert
 * database `Date` values with `toISOString()`, read `numeric` amounts as strings, and omit
 * optional keys whose SQL `NULL` means unset.
 *
 * @param input - Untrusted data in the expense plan record shape.
 * @returns The parsed plan or a `VALIDATION_FAILED` error with `details.issues`.
 */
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
 * others yield `INVALID_TRANSITION` with `details: { from, to: "planned" }`, the same
 * shape as the status transitions. The clock is read after validation.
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
        { from: plan.status, to: "planned" },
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
