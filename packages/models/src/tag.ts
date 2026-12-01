import { z } from "zod";
import { TimestampSchema } from "./common.js";
import type { OpContext } from "./deps.js";
import { asTagId, TagIdSchema } from "./ids.js";
import type { Result } from "./result.js";
import { parseWith } from "./validate.js";

export const TagSchema = z
  .object({
    id: TagIdSchema,
    name: z.string().trim().min(1).max(50),
    color: z
      .string()
      .regex(/^#[0-9a-fA-F]{6}$/)
      .exactOptional(),
    createdAt: TimestampSchema,
    updatedAt: TimestampSchema,
  })
  .readonly();

export type Tag = z.infer<typeof TagSchema>;

export type CreateTagInput = { name: string; color?: string };

/** id from `ctx.ids`, createdAt = updatedAt = one `ctx.clock.now()` call. Validated by TagSchema. */
export function createTag(input: CreateTagInput, ctx: OpContext): Result<Tag> {
  const now = ctx.clock.now();
  return parseWith(TagSchema, {
    ...input,
    id: asTagId(ctx.ids.generate()),
    createdAt: now,
    updatedAt: now,
  });
}
