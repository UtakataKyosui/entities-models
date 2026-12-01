import { z } from "zod";

/**
 * Schema for a {@link Timestamp}: exactly the `Date.prototype.toISOString()` format.
 *
 * @remarks
 * UTC with a `Z` suffix and exactly 3 fractional digits, e.g. `"2026-01-02T03:04:05.678Z"`.
 * Rejected: no milliseconds (`"...:05Z"`), offsets (`"+09:00"`), impossible dates.
 * Produce values with `new Date(...).toISOString()` or a {@link Clock}; never hand-format them.
 *
 * @example
 * ```ts
 * TimestampSchema.safeParse("2026-01-02T03:04:05.678Z").success; // true
 * TimestampSchema.safeParse("2026-01-02T03:04:05Z").success; // false (no ms)
 * ```
 */
export const TimestampSchema = z.iso.datetime({ precision: 3 });
/**
 * Schema for an {@link IsoDate}: a calendar date `YYYY-MM-DD` with no time or zone.
 * Impossible dates such as `"2026-02-30"` are rejected.
 */
export const IsoDateSchema = z.iso.date();
/**
 * Schema for a currency code: three uppercase ASCII letters, e.g. `"JPY"`, `"USD"`.
 * Format check only; the code is not checked against the ISO-4217 list.
 */
export const CurrencyCodeSchema = z.string().regex(/^[A-Z]{3}$/);
/**
 * Schema for {@link Money}: an integer `amount` in minor units (≥ 0) plus a currency code.
 *
 * @remarks
 * Minor units: JPY 1500 → `1500`, USD 12.34 → `1234`. Fractions and negatives are rejected.
 * Parsed output is frozen.
 */
export const MoneySchema = z
  .object({
    amount: z.number().int().nonnegative(),
    currency: CurrencyCodeSchema,
  })
  .readonly();
/** Schema for one custom attribute value: `string | number | boolean | null`. */
export const AttributeValueSchema = z.union([
  z.string(),
  z.number(),
  z.boolean(),
  z.null(),
]);
/**
 * Schema for {@link Attributes}: free-form, user-defined fields as a flat
 * `Record<string, string | number | boolean | null>` (no nested objects or arrays). Parsed output is frozen.
 */
export const AttributesSchema = z
  .record(z.string(), AttributeValueSchema)
  .readonly();

/**
 * An instant as a `Date.prototype.toISOString()` string, e.g. `"2026-01-02T03:04:05.678Z"`.
 *
 * @remarks
 * Plain `string` (not branded); validate with {@link TimestampSchema}. Because the format is fixed,
 * lexicographic comparison (`a < b`) equals chronological comparison.
 */
export type Timestamp = string;
/**
 * A calendar date `YYYY-MM-DD` (no time, no zone). Plain `string`; validate with {@link IsoDateSchema}.
 * Lexicographic comparison equals chronological comparison.
 */
export type IsoDate = string;
/**
 * An amount of money. `amount` is a non-negative integer in minor units (JPY 1500 → `1500`,
 * USD 12.34 → `1234`); `currency` is a 3-letter uppercase code such as `"JPY"`.
 *
 * @example
 * ```ts
 * const price: Money = { amount: 1234, currency: "USD" }; // $12.34
 * ```
 */
export type Money = z.infer<typeof MoneySchema>;
/** One custom attribute value: `string | number | boolean | null`. */
export type AttributeValue = z.infer<typeof AttributeValueSchema>;
/**
 * Custom user-defined fields, e.g. `{ color: "red", size: 42, waterproof: true }`.
 * Flat key/value map; values are {@link AttributeValue}.
 */
export type Attributes = z.infer<typeof AttributesSchema>;

/** Internal: entity names, trimmed, 1..200 chars. Not re-exported from index. */
export const NameSchema = z.string().trim().min(1).max(200);
/** Internal: free text (description, notes, reason), ≤ 2000 chars. Not re-exported from index. */
export const FreeTextSchema = z.string().max(2000);
