import * as v from "valibot";
import type { Attributes, AttributeValue, Money } from "./common.js";

/**
 * Freezes the output of `schema` with `Object.freeze` (shallow), like Zod's `.readonly()`.
 * Valibot's own `readonly()` only changes the type, so entity schemas use this helper instead.
 *
 * @example
 * ```ts
 * const Point = frozen(v.object({ x: v.number() }));
 * Object.isFrozen(v.parse(Point, { x: 1 })); // true
 * ```
 */
export function frozen<const TSchema extends v.GenericSchema<unknown, object>>(
  schema: TSchema,
) {
  return v.pipe(
    schema,
    v.transform(
      (output): Readonly<v.InferOutput<TSchema>> => Object.freeze(output),
    ),
  );
}

const TIMESTAMP_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

const isRealTimestamp = (value: string): boolean => {
  const time = Date.parse(value);
  return !Number.isNaN(time) && new Date(time).toISOString() === value;
};

const isRealDate = (value: string): boolean => {
  const time = Date.parse(`${value}T00:00:00.000Z`);
  return !Number.isNaN(time) && new Date(time).toISOString().startsWith(value);
};

/**
 * Valibot version of `TimestampSchema`: exactly the `Date.prototype.toISOString()` format
 * (UTC `Z`, 3 fractional digits, existing instants only).
 */
export const TimestampSchema = v.pipe(
  v.string(),
  v.regex(TIMESTAMP_PATTERN),
  v.check(isRealTimestamp),
);
/** Valibot version of `IsoDateSchema`: a real calendar date `YYYY-MM-DD`. */
export const IsoDateSchema = v.pipe(
  v.string(),
  v.regex(ISO_DATE_PATTERN),
  v.check(isRealDate),
);
/** Valibot version of `CurrencyCodeSchema`: three uppercase ASCII letters. */
export const CurrencyCodeSchema = v.pipe(v.string(), v.regex(/^[A-Z]{3}$/));
/** Valibot version of `MoneySchema`: integer minor units (≥ 0) plus a currency code; output is frozen. */
export const MoneySchema: v.GenericSchema<unknown, Money> = frozen(
  v.object({
    amount: v.pipe(v.number(), v.safeInteger(), v.minValue(0)),
    currency: CurrencyCodeSchema,
  }),
);
/** Valibot version of `AttributeValueSchema`: `string | number | boolean | null`. */
export const AttributeValueSchema: v.GenericSchema<unknown, AttributeValue> =
  v.union([v.string(), v.pipe(v.number(), v.finite()), v.boolean(), v.null()]);
/** Valibot version of `AttributesSchema`: a flat string-keyed record of {@link AttributeValueSchema}; output is frozen. */
export const AttributesSchema: v.GenericSchema<unknown, Attributes> = frozen(
  v.pipe(
    v.unknown(),
    v.check((input) => !Array.isArray(input)),
    v.record(v.string(), AttributeValueSchema),
  ),
);
