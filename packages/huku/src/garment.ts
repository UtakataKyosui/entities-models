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

/** Validates a non-empty string and brands the result as a {@link GarmentId}. */
export const GarmentIdSchema = z.string().min(1).brand<"GarmentId">();
/** A garment identifier. Its JSON and database representation is a non-empty string. */
export type GarmentId = z.infer<typeof GarmentIdSchema>;

/** Why a garment left the wardrobe: `"given"`, `"sold"`, `"discarded"`, or `"other"`. */
export const DisposalReasonSchema = z.enum([
  "given",
  "sold",
  "discarded",
  "other",
]);
/** A reason for disposing of a garment. See {@link DisposalReasonSchema}. */
export type DisposalReason = z.infer<typeof DisposalReasonSchema>;

/** The reason and date (`YYYY-MM-DD`) a garment was disposed of. Parsed output is frozen. */
export const DisposalRecordSchema = z
  .strictObject({ reason: DisposalReasonSchema, date: IsoDateSchema })
  .readonly();
/** A disposal record. See {@link DisposalRecordSchema}. */
export type DisposalRecord = z.infer<typeof DisposalRecordSchema>;

const labelSchema = z.string().trim().min(1).max(200);
const garmentFields = z.object({
  name: labelSchema,
  category: labelSchema,
  brand: labelSchema.exactOptional(),
  size: labelSchema.exactOptional(),
  color: labelSchema.exactOptional(),
  material: labelSchema.exactOptional(),
  notes: z.string().max(2000).exactOptional(),
});

/**
 * Validates a complete {@link Garment} record. Parsed records are frozen and unknown keys are stripped.
 *
 * @remarks
 * Required fields are `id`, `name`, `category`, `createdAt`, and `updatedAt`.
 * The ID is a non-empty string. Timestamps use UTC with a `Z` suffix and exactly three
 * fractional digits. Names, categories, brands, sizes, colors, and materials are free-form
 * labels. After trimming, each label must be 1–200 characters long. Notes preserve whitespace
 * and allow up to 2000 characters.
 * Omit unset optional fields. Their values must be strings when present.
 *
 * The optional `disposal` object (`reason` and `date`) marks a garment that has been given away,
 * sold, discarded, or otherwise removed from the wardrobe. `reason` is one of `"given"`, `"sold"`,
 * `"discarded"`, or `"other"`, and `date` is a `YYYY-MM-DD` date. Omit `disposal` for a garment
 * still in use; records saved before this field existed parse as active garments.
 *
 * Match these constraints in OpenAPI response schemas that expose the garment directly.
 * Use {@link CreateGarmentInput} and {@link GarmentPatch} to model the corresponding request bodies.
 */
export const GarmentSchema = garmentFields
  .extend({
    id: GarmentIdSchema,
    disposal: DisposalRecordSchema.exactOptional(),
    createdAt: TimestampSchema,
    updatedAt: TimestampSchema,
  })
  .readonly();

/** A validated wardrobe record with a branded ID. See {@link GarmentSchema} for field constraints. */
export type Garment = z.infer<typeof GarmentSchema>;

/** Creation input for {@link createGarment}. Supply a name and category plus any optional labels or notes. */
export type CreateGarmentInput = Readonly<z.input<typeof garmentFields>>;

/**
 * Validates external data against {@link GarmentSchema}.
 *
 * @remarks
 * Map API payloads and Drizzle rows to the garment shape first. Rename keys as needed,
 * convert database `Date` values with `toISOString()`, and omit optional keys whose SQL
 * `NULL` means unset.
 *
 * @param input - Untrusted data in the garment record shape.
 * @returns The parsed garment or a `VALIDATION_FAILED` error with `details.issues`.
 */
export function parseGarment(input: unknown): Result<Garment> {
  return parseWith(GarmentSchema, input);
}

/**
 * Creates a validated garment from a name, category and optional labels or notes.
 * Invalid input returns `VALIDATION_FAILED` before the injected ID source or
 * clock is called. Success returns the garment for the caller to save.
 */
export function createGarment(
  input: CreateGarmentInput,
  ctx: OpContext,
): Result<Garment> {
  const checked = parseWith(garmentFields, input);
  if (!checked.ok) return checked;

  const id = ctx.ids.generate();
  const now = ctx.clock.now();
  return parseGarment({ ...checked.value, id, createdAt: now, updatedAt: now });
}

/**
 * Update input for {@link updateGarment}. Omit a key to keep its value.
 * Explicit `undefined` also keeps the value in TypeScript. Use `null` to clear
 * `brand`, `size`, `color`, `material`, or `notes`.
 */
export type GarmentPatch = Readonly<{
  name?: string | undefined;
  category?: string | undefined;
  brand?: string | null | undefined;
  size?: string | null | undefined;
  color?: string | null | undefined;
  material?: string | null | undefined;
  notes?: string | null | undefined;
}>;

const patchKeys = garmentFields.keyof().options;
const garmentWithoutUpdatedAt = GarmentSchema.unwrap().omit({
  updatedAt: true,
});

/** Returns an updated garment. Omitted keys keep their values; null clears an optional field. */
export function updateGarment(
  garment: Garment,
  patch: GarmentPatch,
  ctx: Pick<OpContext, "clock">,
): Result<Garment> {
  const candidate: Record<string, unknown> = { ...garment };
  for (const key of patchKeys) {
    if (!Object.hasOwn(patch, key)) continue;
    const value = patch[key];
    if (value === null) delete candidate[key];
    else if (value !== undefined) candidate[key] = value;
  }

  const checked = parseWith(garmentWithoutUpdatedAt, candidate);
  if (!checked.ok) return checked;
  return parseGarment({ ...checked.value, updatedAt: ctx.clock.now() });
}

/**
 * Records that a garment left the wardrobe. `date` defaults to the current UTC date from the
 * injected clock. The garment keeps its other fields and stays available to filters.
 * Disposing of an already disposed garment yields `INVALID_TRANSITION`; an invalid date yields
 * `VALIDATION_FAILED`.
 */
export function disposeGarment(
  garment: Garment,
  disposal: Readonly<{
    reason: DisposalReason;
    date?: string | undefined;
  }>,
  ctx: Pick<OpContext, "clock">,
): Result<Garment> {
  const checked = parseGarment(garment);
  if (!checked.ok) return checked;
  if (checked.value.disposal !== undefined) {
    return err(
      domainError("INVALID_TRANSITION", "Garment is already disposed of", {
        from: "disposed",
        to: "disposed",
      }),
    );
  }
  const now = ctx.clock.now();
  const record = parseWith(DisposalRecordSchema, {
    reason: disposal.reason,
    date: disposal.date ?? now.slice(0, 10),
  });
  if (!record.ok) return record;
  return parseGarment({
    ...checked.value,
    disposal: record.value,
    updatedAt: now,
  });
}

/** Returns a disposed garment to the active wardrobe by removing its disposal record. Other garments yield `INVALID_TRANSITION`. */
export function restoreGarment(
  garment: Garment,
  ctx: Pick<OpContext, "clock">,
): Result<Garment> {
  const checked = parseGarment(garment);
  if (!checked.ok) return checked;
  if (checked.value.disposal === undefined) {
    return err(
      domainError("INVALID_TRANSITION", "Garment is not disposed of", {
        from: "active",
        to: "active",
      }),
    );
  }
  const { disposal: _disposal, ...rest } = checked.value;
  return parseGarment({ ...rest, updatedAt: ctx.clock.now() });
}
