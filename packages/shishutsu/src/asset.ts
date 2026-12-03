import {
  type OpContext,
  parseWith,
  type Result,
  TimestampSchema,
} from "@utakatakyosui/utils-core";
import { z } from "zod";
import { type DecimalMoney, DecimalMoneySchema } from "./decimal.js";

/** Validates a non-empty string and brands the result as an {@link AssetId}. */
export const AssetIdSchema = z.string().min(1).brand<"AssetId">();
/** A registered asset identifier. Its JSON representation is a non-empty string. */
export type AssetId = z.infer<typeof AssetIdSchema>;
/** Where the money is kept: cash, a bank account, an investment, or anything else. */
export const AssetKindSchema = z.enum(["cash", "bank", "investment", "other"]);
export type AssetKind = z.infer<typeof AssetKindSchema>;

const labelSchema = z.string().trim().min(1).max(200);
const assetFields = z.strictObject({
  name: labelSchema,
  kind: AssetKindSchema,
  balance: DecimalMoneySchema,
  monthlyContribution: DecimalMoneySchema.exactOptional(),
  usableForPurchases: z.boolean(),
  notes: z.string().max(2000).exactOptional(),
});

type AssetAmounts = Readonly<{
  balance: DecimalMoney;
  monthlyContribution?: DecimalMoney;
}>;
const currenciesMatch = (asset: AssetAmounts) =>
  asset.monthlyContribution === undefined ||
  asset.monthlyContribution.currency === asset.balance.currency;
const currenciesMatchIssue = {
  message: "monthlyContribution must use the balance currency",
  path: ["monthlyContribution", "currency"],
};
const createFields = assetFields.refine(currenciesMatch, currenciesMatchIssue);

/**
 * Validates a complete {@link Asset} record. Parsed records are frozen.
 *
 * @remarks
 * An asset is money the user has registered: a wallet, a bank account, an investment
 * account and so on. Required fields are `id`, `name`, `kind`, `balance`,
 * `usableForPurchases`, `createdAt`, and `updatedAt`. The ID is a non-empty string.
 * Timestamps use UTC with a `Z` suffix and exactly three fractional digits. `name` is a
 * trimmed label of 1–200 characters. `kind` is `"cash"`, `"bank"`, `"investment"`, or
 * `"other"`. `balance` is the current amount and `monthlyContribution` the amount added
 * each month; both are {@link DecimalMoney} values whose `amount` is a decimal string,
 * normalized to its canonical form, and `monthlyContribution` must use the currency of
 * `balance`. `usableForPurchases: false` marks money that must not be spent on planned
 * expenses, such as an emergency fund. Notes preserve whitespace and allow up to 2000
 * characters. Omit unset optional fields; unknown keys are rejected.
 *
 * Match these constraints in OpenAPI response schemas that expose the asset directly, with
 * amounts as strings and `usableForPurchases` as a boolean. Use {@link CreateAssetInput} and
 * {@link AssetPatch} to model the corresponding request bodies. In Drizzle, store each amount
 * as a `numeric(21, 6)` (PostgreSQL) or `text` (SQLite) column read as a string, next to a
 * currency column.
 */
export const AssetSchema = assetFields
  .extend({
    id: AssetIdSchema,
    createdAt: TimestampSchema,
    updatedAt: TimestampSchema,
  })
  .refine(currenciesMatch, currenciesMatchIssue)
  .readonly();
/** A validated registered asset. See {@link AssetSchema} for field constraints. */
export type Asset = z.infer<typeof AssetSchema>;

/** Creation input for {@link createAsset}. `usableForPurchases` defaults to `true`. */
export type CreateAssetInput = Readonly<
  Omit<z.input<typeof assetFields>, "usableForPurchases"> & {
    usableForPurchases?: boolean;
  }
>;

/**
 * Validates external data against {@link AssetSchema}.
 *
 * @remarks
 * Map API payloads and Drizzle rows to the asset shape first. Rename keys as needed, convert
 * database `Date` values with `toISOString()`, read `numeric` amounts as strings, and omit
 * optional keys whose SQL `NULL` means unset.
 *
 * @param input - Untrusted data in the asset record shape.
 * @returns The parsed asset or a `VALIDATION_FAILED` error with `details.issues`.
 */
export function parseAsset(input: unknown): Result<Asset> {
  return parseWith(AssetSchema, input);
}

/**
 * Registers an asset. Invalid input returns `VALIDATION_FAILED` before the injected
 * ID source or clock is called. No data is saved.
 */
export function createAsset(
  input: CreateAssetInput,
  ctx: OpContext,
): Result<Asset> {
  const checked = parseWith(createFields, {
    ...input,
    usableForPurchases: input.usableForPurchases ?? true,
  });
  if (!checked.ok) return checked;

  const id = ctx.ids.generate();
  const now = ctx.clock.now();
  return parseAsset({ ...checked.value, id, createdAt: now, updatedAt: now });
}

/**
 * Update input for {@link updateAsset}. Omit a key or pass `undefined` to keep its
 * value. Use `null` to clear `monthlyContribution` or `notes`.
 */
export type AssetPatch = Readonly<{
  name?: string | undefined;
  kind?: AssetKind | undefined;
  balance?: DecimalMoney | undefined;
  monthlyContribution?: DecimalMoney | null | undefined;
  usableForPurchases?: boolean | undefined;
  notes?: string | null | undefined;
}>;

const patchKeys = assetFields.keyof().options;

/**
 * Returns an updated asset. The merged record is validated before the clock is read;
 * changing `balance` to another currency also requires a matching `monthlyContribution`.
 */
export function updateAsset(
  asset: Asset,
  patch: AssetPatch,
  ctx: Pick<OpContext, "clock">,
): Result<Asset> {
  const candidate: Record<string, unknown> = { ...asset };
  for (const key of patchKeys) {
    if (!Object.hasOwn(patch, key)) continue;
    const value = patch[key];
    if (value === null) delete candidate[key];
    else if (value !== undefined) candidate[key] = value;
  }

  const checked = parseAsset(candidate);
  if (!checked.ok) return checked;
  return parseAsset({ ...checked.value, updatedAt: ctx.clock.now() });
}
