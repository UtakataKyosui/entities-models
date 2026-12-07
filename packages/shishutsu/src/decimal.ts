import { CurrencyCodeSchema } from "@utakatakyosui/utils-core";
import { Decimal } from "decimal.js";
import { z } from "zod";

/** Module-local configuration; the global `Decimal` settings are never changed. */
const D = Decimal.clone({ precision: 40, rounding: Decimal.ROUND_HALF_EVEN });

const decimalAmountPattern = /^(0|[1-9]\d{0,14})(\.\d{1,6})?$/;

/** Formats a finite decimal in plain notation without trailing fractional zeros. */
function canonical(value: Decimal): string {
  return value.toFixed();
}

/** Internal: canonical form of an already-validated decimal string (shared with the Valibot schemas). */
export function canonicalDecimalAmount(value: string): string {
  return canonical(new D(value));
}

/**
 * Validates a non-negative decimal string and returns its canonical form.
 *
 * @remarks
 * Accepts up to 15 integer digits and up to 6 fractional digits, without sign, exponent or
 * leading zeros. Trailing fractional zeros are removed: `"1500.50"` → `"1500.5"`, `"1.0"` → `"1"`.
 */
export const DecimalAmountSchema = z
  .string()
  .regex(decimalAmountPattern)
  .transform((value) => canonical(new D(value)));
/** A canonical non-negative decimal string such as `"1500.5"`. See {@link DecimalAmountSchema}. */
export type DecimalAmount = z.infer<typeof DecimalAmountSchema>;

/** Validates a decimal amount with a currency code. Parsed output is frozen. */
export const DecimalMoneySchema = z
  .strictObject({ amount: DecimalAmountSchema, currency: CurrencyCodeSchema })
  .readonly();
/** An exact decimal amount of money, e.g. `{ amount: "1500.5", currency: "JPY" }`. */
export type DecimalMoney = z.infer<typeof DecimalMoneySchema>;

/** Compares two valid decimal amounts numerically. */
export function compareDecimalAmounts(
  a: DecimalAmount,
  b: DecimalAmount,
): -1 | 0 | 1 {
  const order = new D(a).cmp(new D(b));
  return order < 0 ? -1 : order > 0 ? 1 : 0;
}

/** Adds two valid decimal amounts exactly. The result may exceed the schema's digit limits. */
export function addDecimalAmounts(
  a: DecimalAmount,
  b: DecimalAmount,
): DecimalAmount {
  return canonical(new D(a).plus(b));
}
