import { z } from "zod";
import { FreeTextSchema, NameSchema, TimestampSchema } from "./common.js";
import type { OpContext } from "./deps.js";
import { asLocationId, type LocationId, LocationIdSchema } from "./ids.js";
import type { Result } from "./result.js";
import { dropUndefined, parseWith } from "./validate.js";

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
 *   schema; use the tree helpers in `@utakatakyosui/btsu/core` (which return `CYCLE_DETECTED` / `NOT_FOUND`).
 * - `description?` — free text, ≤ 2000 chars.
 * - `createdAt`, `updatedAt` — {@link Timestamp}s.
 */
export type Location = z.infer<typeof LocationSchema>;

/**
 * Input for {@link createLocation}. An optional key set to `undefined` is treated as absent (same as omitting it).
 */
export type CreateLocationInput = {
  name: string;
  parentId?: LocationId | undefined;
  description?: string | undefined;
};

/** Location fields supplied by the caller of {@link createLocation} (everything except the generated ones). */
const LocationInputSchema = LocationSchema.unwrap().omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

/**
 * Creates a new {@link Location} with a generated ID and timestamps.
 *
 * @remarks
 * `id` = `asLocationId(ctx.ids.generate())`; `createdAt` = `updatedAt` = one `ctx.clock.now()` call.
 * Keys whose value is `undefined` are treated as absent. The input is validated first: on failure
 * `VALIDATION_FAILED` is returned and neither `ctx.clock.now()` nor `ctx.ids.generate()` is called.
 * Otherwise each is called once and the result is validated by {@link LocationSchema} (an invalid injected
 * clock or ID value still yields `VALIDATION_FAILED` after those calls). `parentId` is not checked for existence.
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
  const candidate = dropUndefined(input);
  const checked = parseWith(LocationInputSchema, candidate);
  if (!checked.ok) return checked;
  const now = ctx.clock.now();
  return parseWith(LocationSchema, {
    ...candidate,
    id: asLocationId(ctx.ids.generate()),
    createdAt: now,
    updatedAt: now,
  });
}
