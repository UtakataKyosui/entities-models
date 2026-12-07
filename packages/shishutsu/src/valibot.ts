import {
  CurrencyCodeSchema,
  frozen,
  IsoDateSchema,
  TimestampSchema,
} from "@utakatakyosui/utils-core/valibot";
import * as v from "valibot";
import type { AssetId } from "./asset.js";
import { canonicalDecimalAmount } from "./decimal.js";
import type { ExpensePlanId } from "./models.js";

export {
  CurrencyCodeSchema,
  IsoDateSchema,
  TimestampSchema,
} from "@utakatakyosui/utils-core/valibot";

/** Valibot version of `DecimalAmountSchema`: a non-negative decimal string, output in canonical form. */
export const DecimalAmountSchema = v.pipe(
  v.string(),
  v.regex(/^(0|[1-9]\d{0,14})(\.\d{1,6})?$/),
  v.transform(canonicalDecimalAmount),
);

/** Valibot version of `DecimalMoneySchema`: unknown keys are rejected and output is frozen. */
export const DecimalMoneySchema = frozen(
  v.strictObject({ amount: DecimalAmountSchema, currency: CurrencyCodeSchema }),
);

const labelSchema = v.pipe(
  v.string(),
  v.trim(),
  v.minLength(1),
  v.maxLength(200),
);
const notesSchema = v.pipe(v.string(), v.maxLength(2000));

/** Valibot version of `AssetIdSchema`: a non-empty string, branded. */
export const AssetIdSchema: v.GenericSchema<string, AssetId> = v.pipe(
  v.string(),
  v.minLength(1),
  v.transform((id) => id as AssetId),
);

/** Valibot version of `AssetKindSchema`. */
export const AssetKindSchema = v.picklist([
  "cash",
  "bank",
  "investment",
  "other",
]);

/** Valibot version of `AssetSchema`: unknown keys are rejected, `monthlyContribution` must use the balance currency, and output is frozen. */
export const AssetSchema = frozen(
  v.pipe(
    v.strictObject({
      name: labelSchema,
      kind: AssetKindSchema,
      balance: DecimalMoneySchema,
      monthlyContribution: v.exactOptional(DecimalMoneySchema),
      usableForPurchases: v.boolean(),
      notes: v.exactOptional(notesSchema),
      id: AssetIdSchema,
      createdAt: TimestampSchema,
      updatedAt: TimestampSchema,
    }),
    v.forward(
      v.check(
        (asset) =>
          asset.monthlyContribution === undefined ||
          asset.monthlyContribution.currency === asset.balance.currency,
        "monthlyContribution must use the balance currency",
      ),
      ["monthlyContribution", "currency"],
    ),
  ),
);

/** Valibot version of `ExpensePlanIdSchema`: a non-empty string, branded. */
export const ExpensePlanIdSchema: v.GenericSchema<string, ExpensePlanId> =
  v.pipe(
    v.string(),
    v.minLength(1),
    v.transform((id) => id as ExpensePlanId),
  );

/** Valibot version of `ExpensePrioritySchema`. */
export const ExpensePrioritySchema = v.picklist(["high", "medium", "low"]);

/** Valibot version of `ExpensePlanStatusSchema`. */
export const ExpensePlanStatusSchema = v.picklist([
  "planned",
  "purchased",
  "cancelled",
]);

/** Valibot version of `PurchaseRecordSchema`: unknown keys are rejected and output is frozen. */
export const PurchaseRecordSchema = frozen(
  v.strictObject({ date: IsoDateSchema, amount: DecimalMoneySchema }),
);

/**
 * Valibot version of `ExpensePlanSchema`: unknown keys are rejected and output is frozen. A plan has a
 * `purchase` exactly when its status is `"purchased"`, in the estimate's currency, on or after `createdAt`.
 */
export const ExpensePlanSchema = frozen(
  v.pipe(
    v.strictObject({
      title: labelSchema,
      category: v.exactOptional(labelSchema),
      notes: v.exactOptional(notesSchema),
      estimate: DecimalMoneySchema,
      priority: ExpensePrioritySchema,
      earliestDate: v.exactOptional(IsoDateSchema),
      deadline: v.exactOptional(IsoDateSchema),
      id: ExpensePlanIdSchema,
      status: ExpensePlanStatusSchema,
      purchase: v.exactOptional(PurchaseRecordSchema),
      createdAt: TimestampSchema,
      updatedAt: TimestampSchema,
    }),
    v.forward(
      v.check(
        (plan) =>
          plan.earliestDate === undefined ||
          plan.deadline === undefined ||
          plan.earliestDate <= plan.deadline,
        "deadline must not be before earliestDate",
      ),
      ["deadline"],
    ),
    v.forward(
      v.check(
        (plan) =>
          (plan.status === "purchased") === (plan.purchase !== undefined),
        "purchase must be present exactly when status is purchased",
      ),
      ["purchase"],
    ),
    v.forward(
      v.check(
        (plan) =>
          plan.purchase === undefined ||
          plan.purchase.amount.currency === plan.estimate.currency,
        "purchase amount must use the estimate currency",
      ),
      // forward() types nested paths of frozen sub-objects only two levels deep.
      ["purchase", "amount", "currency"] as never,
    ),
    v.forward(
      v.check(
        (plan) =>
          plan.purchase === undefined ||
          plan.purchase.date >= plan.createdAt.slice(0, 10),
        "purchase date must not be before createdAt",
      ),
      ["purchase", "date"],
    ),
  ),
);

/** Valibot version of `AvailableFundsSchema`: unknown keys are rejected and output is frozen. */
export const AvailableFundsSchema = frozen(
  v.strictObject({
    currency: CurrencyCodeSchema,
    balance: DecimalAmountSchema,
    monthlySavings: DecimalAmountSchema,
  }),
);

/** Valibot version of `YearMonthSchema`: a `YYYY-MM` string. */
export const YearMonthSchema = v.pipe(
  v.string(),
  v.regex(/^\d{4}-(0[1-9]|1[0-2])$/),
);
