import { z } from "zod";
import { FreeTextSchema, NameSchema, TimestampSchema } from "./common.js";
import type { OpContext } from "./deps.js";
import { asCategoryId, type CategoryId, CategoryIdSchema } from "./ids.js";
import type { Result } from "./result.js";
import { parseWith } from "./validate.js";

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
 *   schema; use the tree helpers in `@entities-models/core` (which return `CYCLE_DETECTED` / `NOT_FOUND`).
 * - `description?` — free text, ≤ 2000 chars.
 * - `createdAt`, `updatedAt` — {@link Timestamp}s.
 */
export type Category = z.infer<typeof CategorySchema>;

/** Input for {@link createCategory}. Omit optional keys rather than passing `undefined`. */
export type CreateCategoryInput = {
  name: string;
  parentId?: CategoryId;
  description?: string;
};

/**
 * Creates a new {@link Category} with a generated ID and timestamps.
 *
 * @remarks
 * `id` = `asCategoryId(ctx.ids.generate())`; `createdAt` = `updatedAt` = one `ctx.clock.now()` call.
 * Validated by {@link CategorySchema}. Calls `ctx.clock.now()` and `ctx.ids.generate()` once each, even when
 * validation fails. `parentId` is not checked for existence.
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
  const now = ctx.clock.now();
  return parseWith(CategorySchema, {
    ...input,
    id: asCategoryId(ctx.ids.generate()),
    createdAt: now,
    updatedAt: now,
  });
}
