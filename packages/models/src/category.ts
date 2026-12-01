import { z } from "zod";
import { FreeTextSchema, NameSchema, TimestampSchema } from "./common.js";
import type { OpContext } from "./deps.js";
import { asCategoryId, type CategoryId, CategoryIdSchema } from "./ids.js";
import type { Result } from "./result.js";
import { parseWith } from "./validate.js";

export const CategorySchema = z
  .object({
    id: CategoryIdSchema,
    name: NameSchema,
    /** Absent = root. */
    parentId: CategoryIdSchema.exactOptional(),
    description: FreeTextSchema.exactOptional(),
    createdAt: TimestampSchema,
    updatedAt: TimestampSchema,
  })
  .readonly();

export type Category = z.infer<typeof CategorySchema>;

export type CreateCategoryInput = {
  name: string;
  parentId?: CategoryId;
  description?: string;
};

/** id from `ctx.ids`, createdAt = updatedAt = one `ctx.clock.now()` call. Validated by CategorySchema. */
export function createCategory(
  input: CreateCategoryInput,
  ctx: OpContext,
): Result<Category> {
  const now = ctx.clock.now();
  return parseWith(CategorySchema, {
    ...input,
    id: asCategoryId(ctx.ids.generate()),
    createdAt: now,
    updatedAt: now,
  });
}
