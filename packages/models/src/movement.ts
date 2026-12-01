import { z } from "zod";
import { FreeTextSchema, TimestampSchema } from "./common.js";
import {
  ItemIdSchema,
  LoanIdSchema,
  LocationIdSchema,
  MovementIdSchema,
} from "./ids.js";
import { ItemStatusSchema } from "./item.js";

const base = {
  id: MovementIdSchema,
  itemId: ItemIdSchema,
  at: TimestampSchema,
  reason: FreeTextSchema.exactOptional(),
};

export const QuantityChangeCauseSchema = z.enum([
  "adjust",
  "consume",
  "restock",
]);
export type QuantityChangeCause = z.infer<typeof QuantityChangeCauseSchema>;

/** delta = after − before (not enforced by the schema). */
export const QuantityChangedSchema = z
  .object({
    ...base,
    type: z.literal("quantity_changed"),
    cause: QuantityChangeCauseSchema,
    before: z.number(),
    after: z.number(),
    delta: z.number(),
  })
  .readonly();
export type QuantityChanged = z.infer<typeof QuantityChangedSchema>;

/** from/to absent = no location. */
export const MovedSchema = z
  .object({
    ...base,
    type: z.literal("moved"),
    from: LocationIdSchema.exactOptional(),
    to: LocationIdSchema.exactOptional(),
  })
  .readonly();
export type Moved = z.infer<typeof MovedSchema>;

/** loanId is set by lend/return. */
export const StatusChangedSchema = z
  .object({
    ...base,
    type: z.literal("status_changed"),
    from: ItemStatusSchema,
    to: ItemStatusSchema,
    loanId: LoanIdSchema.exactOptional(),
  })
  .readonly();
export type StatusChanged = z.infer<typeof StatusChangedSchema>;

/** Append-only history event. */
export const StockMovementSchema = z.discriminatedUnion("type", [
  QuantityChangedSchema,
  MovedSchema,
  StatusChangedSchema,
]);
export type StockMovement = z.infer<typeof StockMovementSchema>;
