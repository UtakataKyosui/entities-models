import { TimestampSchema } from "@utakatakyosui/utils-core";
import { z } from "zod";
import { FreeTextSchema } from "./common.js";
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

/** Schema for {@link QuantityChangeCause}. */
export const QuantityChangeCauseSchema = z.enum([
  "adjust",
  "consume",
  "restock",
]);
/**
 * Why a quantity changed, recorded on {@link QuantityChanged}:
 * `"adjust"` (core `adjustQuantity` / `setQuantity`, e.g. stock-take correction),
 * `"consume"` (core `consume`, used up), `"restock"` (core `restock`, bought more).
 */
export type QuantityChangeCause = z.infer<typeof QuantityChangeCauseSchema>;

/** Schema for the {@link QuantityChanged} variant of {@link StockMovement}. */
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
/**
 * {@link StockMovement} variant `type: "quantity_changed"`: an item's quantity changed.
 *
 * @remarks
 * - `cause` — {@link QuantityChangeCause}.
 * - `before`, `after` — quantity before/after the change.
 * - `delta` — `after − before` (negative for consumption).
 *
 * The schema only checks that these are numbers; it does not enforce `delta = after − before` or
 * non-negativity. Core operations always produce consistent values.
 */
export type QuantityChanged = z.infer<typeof QuantityChangedSchema>;

/** Schema for the {@link Moved} variant of {@link StockMovement}. */
export const MovedSchema = z
  .object({
    ...base,
    type: z.literal("moved"),
    from: LocationIdSchema.exactOptional(),
    to: LocationIdSchema.exactOptional(),
  })
  .readonly();
/**
 * {@link StockMovement} variant `type: "moved"`: an item's `locationId` changed (core `moveItem`).
 *
 * @remarks
 * - `from?` — previous {@link LocationId}; absent = the item had no location.
 * - `to?` — new {@link LocationId}; absent = the location was removed.
 */
export type Moved = z.infer<typeof MovedSchema>;

/** Schema for the {@link StatusChanged} variant of {@link StockMovement}. */
export const StatusChangedSchema = z
  .object({
    ...base,
    type: z.literal("status_changed"),
    from: ItemStatusSchema,
    to: ItemStatusSchema,
    loanId: LoanIdSchema.exactOptional(),
  })
  .readonly();
/**
 * {@link StockMovement} variant `type: "status_changed"`: an item's {@link ItemStatus} changed.
 *
 * @remarks
 * - `from`, `to` — previous and new status.
 * - `loanId?` — the related {@link Loan}; present only for lend (`active → lent`) and return (`lent → active`).
 */
export type StatusChanged = z.infer<typeof StatusChangedSchema>;

/**
 * Schema for {@link StockMovement}: a discriminated union on `type`. Unknown keys stripped, output frozen.
 * Prefer {@link parseStockMovement} (returns a {@link Result}) over `.parse` (throws).
 */
export const StockMovementSchema = z.discriminatedUnion("type", [
  QuantityChangedSchema,
  MovedSchema,
  StatusChangedSchema,
]);
/**
 * An append-only history event for one item, emitted by every `@utakatakyosui/btsu/core` stock operation
 * alongside the updated item. Store it; never edit or delete past movements.
 *
 * @remarks
 * Discriminate on `type`: {@link QuantityChanged} (`"quantity_changed"`), {@link Moved} (`"moved"`),
 * {@link StatusChanged} (`"status_changed"`). Every variant has:
 *
 * - `id` — {@link MovementId}.
 * - `itemId` — the affected {@link Item}.
 * - `at` — {@link Timestamp}; equals the item's new `updatedAt`.
 * - `reason?` — optional user-supplied free text, ≤ 2000 chars.
 *
 * This package has no factory for movements; they are created by core operations.
 *
 * @example
 * ```ts
 * function describe(m: StockMovement): string {
 *   switch (m.type) {
 *     case "quantity_changed":
 *       return `${m.cause}: ${m.before} -> ${m.after}`;
 *     case "moved":
 *       return `moved ${m.from ?? "(none)"} -> ${m.to ?? "(none)"}`;
 *     case "status_changed":
 *       return `${m.from} -> ${m.to}`;
 *   }
 * }
 * ```
 */
export type StockMovement = z.infer<typeof StockMovementSchema>;
