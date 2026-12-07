import {
  frozen,
  IsoDateSchema,
  TimestampSchema,
} from "@utakatakyosui/utils-core/valibot";
import * as v from "valibot";
import type { GarmentId } from "./garment.js";

export {
  IsoDateSchema,
  TimestampSchema,
} from "@utakatakyosui/utils-core/valibot";

/** Valibot version of `GarmentIdSchema`: a non-empty string, branded as {@link GarmentId}. */
export const GarmentIdSchema: v.GenericSchema<string, GarmentId> = v.pipe(
  v.string(),
  v.minLength(1),
  v.transform((id) => id as GarmentId),
);

/** Valibot version of `DisposalReasonSchema`. */
export const DisposalReasonSchema = v.picklist([
  "given",
  "sold",
  "discarded",
  "other",
]);

/** Valibot version of `DisposalRecordSchema`: unknown keys are rejected and output is frozen. */
export const DisposalRecordSchema = frozen(
  v.strictObject({ reason: DisposalReasonSchema, date: IsoDateSchema }),
);

const labelSchema = v.pipe(
  v.string(),
  v.trim(),
  v.minLength(1),
  v.maxLength(200),
);

/** Valibot version of `GarmentSchema`: unknown keys are stripped and output is frozen. */
export const GarmentSchema = frozen(
  v.object({
    name: labelSchema,
    category: labelSchema,
    brand: v.exactOptional(labelSchema),
    size: v.exactOptional(labelSchema),
    color: v.exactOptional(labelSchema),
    material: v.exactOptional(labelSchema),
    notes: v.exactOptional(v.pipe(v.string(), v.maxLength(2000))),
    id: GarmentIdSchema,
    disposal: v.exactOptional(DisposalRecordSchema),
    createdAt: TimestampSchema,
    updatedAt: TimestampSchema,
  }),
);
