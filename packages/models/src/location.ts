import { z } from "zod";
import { FreeTextSchema, NameSchema, TimestampSchema } from "./common.js";
import type { OpContext } from "./deps.js";
import { asLocationId, type LocationId, LocationIdSchema } from "./ids.js";
import type { Result } from "./result.js";
import { parseWith } from "./validate.js";

/**
 * Schema for {@link Location}. Unknown keys stripped, `name` trimmed, output frozen; explicit `undefined`
 * in an optional field is rejected. Prefer {@link parseLocation} (returns a {@link Result}) over `.parse` (throws).
 */
export const LocationSchema = z
  .object({
    id: LocationIdSchema,
    name: NameSchema,
    /** Absent = root. */
    parentId: LocationIdSchema.exactOptional(),
    description: FreeTextSchema.exactOptional(),
    createdAt: TimestampSchema,
    updatedAt: TimestampSchema,
  })
  .readonly();

/**
 * A node in the physical location hierarchy (e.g. House > Kitchen > Shelf 2). Items reference it via `Item.locationId`.
 *
 * @remarks
 * - `id` — {@link LocationId}.
 * - `name` — trimmed, 1..200 chars. Not required to be unique.
 * - `parentId?` — parent {@link LocationId}; absent = root. Existence and acyclicity are not checked by the
 *   schema; use the tree helpers in `@entities-models/core` (which return `CYCLE_DETECTED` / `NOT_FOUND`).
 * - `description?` — free text, ≤ 2000 chars.
 * - `createdAt`, `updatedAt` — {@link Timestamp}s.
 */
export type Location = z.infer<typeof LocationSchema>;

/** Input for {@link createLocation}. Omit optional keys rather than passing `undefined`. */
export type CreateLocationInput = {
  name: string;
  parentId?: LocationId;
  description?: string;
};

/**
 * Creates a new {@link Location} with a generated ID and timestamps.
 *
 * @remarks
 * `id` = `asLocationId(ctx.ids.generate())`; `createdAt` = `updatedAt` = one `ctx.clock.now()` call.
 * Validated by {@link LocationSchema}. Calls `ctx.clock.now()` and `ctx.ids.generate()` once each, even when
 * validation fails. `parentId` is not checked for existence.
 *
 * @param input - See {@link CreateLocationInput}.
 * @param ctx - Clock and ID source.
 * @returns `ok(location)` or `err` with code `VALIDATION_FAILED`.
 *
 * @example
 * ```ts
 * const parent = createLocation({ name: "House" }, defaultContext);
 * if (parent.ok) {
 *   const child = createLocation({ name: "Kitchen", parentId: parent.value.id }, defaultContext);
 * }
 * ```
 */
export function createLocation(
  input: CreateLocationInput,
  ctx: OpContext,
): Result<Location> {
  const now = ctx.clock.now();
  return parseWith(LocationSchema, {
    ...input,
    id: asLocationId(ctx.ids.generate()),
    createdAt: now,
    updatedAt: now,
  });
}
