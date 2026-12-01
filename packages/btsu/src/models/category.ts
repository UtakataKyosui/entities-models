import { z } from "zod";
import { FreeTextSchema, NameSchema, TimestampSchema } from "./common.js";
import type { OpContext } from "./deps.js";
import { asCategoryId, type CategoryId, CategoryIdSchema } from "./ids.js";
import type { Result } from "./result.js";
import { dropUndefined, parseWith } from "./validate.js";

/**
 * Schema for {@link Category}. Unknown keys stripped, `name` trimmed, output frozen; explicit `undefined`
 * in an optional field is rejected. Prefer {@link parseCategory} (returns a {@link Result}) over `.parse` (throws).
 */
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

/**
 * A node in the user's category hierarchy (e.g. Electronics > Cables). Items reference it via `Item.categoryId`.
 *
 * @remarks
 * - `id` — {@link CategoryId}.
 * - `name` — trimmed, 1..200 chars. Not required to be unique.
 * - `parentId?` — parent {@link CategoryId}; absent = root. Existence and acyclicity are not checked by the
 *   schema; use the tree helpers in `@utakatakyosui/btsu/core` (which return `CYCLE_DETECTED` / `NOT_FOUND`).
 * - `description?` — free text, ≤ 2000 chars.
 * - `createdAt`, `updatedAt` — {@link Timestamp}s.
 */
export type Category = z.infer<typeof CategorySchema>;

/**
 * Input for {@link createCategory}. An optional key set to `undefined` is treated as absent (same as omitting it).
 */
export type CreateCategoryInput = {
  name: string;
  parentId?: CategoryId | undefined;
  description?: string | undefined;
};

/** Category fields supplied by the caller of {@link createCategory} (everything except the generated ones). */
const CategoryInputSchema = CategorySchema.unwrap().omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

/**
 * Creates a new {@link Category} with a generated ID and timestamps.
 *
 * @remarks
 * `id` = `asCategoryId(ctx.ids.generate())`; `createdAt` = `updatedAt` = one `ctx.clock.now()` call.
 * Keys whose value is `undefined` are treated as absent. The input is validated first: on failure
 * `VALIDATION_FAILED` is returned and neither `ctx.clock.now()` nor `ctx.ids.generate()` is called.
 * Otherwise each is called once and the result is validated by {@link CategorySchema} (an invalid injected
 * clock or ID value still yields `VALIDATION_FAILED` after those calls). `parentId` is not checked for existence.
 *
 * @param input - See {@link CreateCategoryInput}.
 * @param ctx - Clock and ID source.
 * @returns `ok(category)` or `err` with code `VALIDATION_FAILED`.
 *
 * @example
 * ```ts
 * const parent = createCategory({ name: "Electronics" }, defaultContext);
 * if (parent.ok) {
 *   const child = createCategory({ name: "Cables", parentId: parent.value.id }, defaultContext);
 * }
 * ```
 */
export function createCategory(
  input: CreateCategoryInput,
  ctx: OpContext,
): Result<Category> {
  const candidate = dropUndefined(input);
  const checked = parseWith(CategoryInputSchema, candidate);
  if (!checked.ok) return checked;
  const now = ctx.clock.now();
  return parseWith(CategorySchema, {
    ...candidate,
    id: asCategoryId(ctx.ids.generate()),
    createdAt: now,
    updatedAt: now,
  });
}
