import { z } from "zod";

/** Exactly `Date.prototype.toISOString()` format (UTC, `Z`, milliseconds). */
export const TimestampSchema = z.iso.datetime({ precision: 3 });
/** `YYYY-MM-DD`. */
export const IsoDateSchema = z.iso.date();
/** ISO-4217 code, e.g. "JPY". */
export const CurrencyCodeSchema = z.string().regex(/^[A-Z]{3}$/);
/** `amount` is an integer in minor units, ≥ 0. */
export const MoneySchema = z
  .object({
    amount: z.number().int().nonnegative(),
    currency: CurrencyCodeSchema,
  })
  .readonly();
export const AttributeValueSchema = z.union([
  z.string(),
  z.number(),
  z.boolean(),
  z.null(),
]);
/** Custom user-defined fields. */
export const AttributesSchema = z
  .record(z.string(), AttributeValueSchema)
  .readonly();

export type Timestamp = string;
export type IsoDate = string;
export type Money = z.infer<typeof MoneySchema>;
export type AttributeValue = z.infer<typeof AttributeValueSchema>;
export type Attributes = z.infer<typeof AttributesSchema>;

/** Internal shared field schemas (not re-exported from index). */
export const NameSchema = z.string().trim().min(1).max(200);
export const FreeTextSchema = z.string().max(2000);
