import {
  type OpContext,
  parseWith,
  type Result,
  TimestampSchema,
} from "@utakatakyosui/btsu/models";
import { z } from "zod";

export const GarmentIdSchema = z.string().min(1).brand<"GarmentId">();
export type GarmentId = z.infer<typeof GarmentIdSchema>;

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

/** A garment record for a wardrobe. Category and size labels are free-form. */
export const GarmentSchema = garmentFields
  .extend({
    id: GarmentIdSchema,
    createdAt: TimestampSchema,
    updatedAt: TimestampSchema,
  })
  .readonly();

export type Garment = z.infer<typeof GarmentSchema>;
export type CreateGarmentInput = Readonly<z.input<typeof garmentFields>>;

export function parseGarment(input: unknown): Result<Garment> {
  return parseWith(GarmentSchema, input);
}

/** Creates a garment with an injected ID and timestamp after validating the input. */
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
