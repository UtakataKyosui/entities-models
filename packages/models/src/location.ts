import { z } from "zod";
import { FreeTextSchema, NameSchema, TimestampSchema } from "./common.js";
import type { OpContext } from "./deps.js";
import { asLocationId, type LocationId, LocationIdSchema } from "./ids.js";
import type { Result } from "./result.js";
import { parseWith } from "./validate.js";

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

export type Location = z.infer<typeof LocationSchema>;

export type CreateLocationInput = {
  name: string;
  parentId?: LocationId;
  description?: string;
};

/** id from `ctx.ids`, createdAt = updatedAt = one `ctx.clock.now()` call. Validated by LocationSchema. */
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
