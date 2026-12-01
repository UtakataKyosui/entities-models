import { z } from "zod";
import { TimestampSchema } from "./common.js";
import type { OpContext } from "./deps.js";
import { asTagId, TagIdSchema } from "./ids.js";
import type { Result } from "./result.js";
import { parseWith } from "./validate.js";

/**
 * Schema for {@link Tag}. Unknown keys stripped, `name` trimmed, output frozen; explicit `undefined`
 * in an optional field is rejected. Prefer {@link parseTag} (returns a {@link Result}) over `.parse` (throws).
 */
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

/**
 * A flat label attached to items via `Item.tagIds`.
 *
 * @remarks
 * - `id` — {@link TagId}.
 * - `name` — trimmed, 1..50 chars. Not required to be unique.
 * - `color?` — `#RRGGBB` hex only (e.g. `"#ff8800"`, either case); names like `"red"` and `#RGB` are rejected.
 * - `createdAt`, `updatedAt` — {@link Timestamp}s.
 */
export type Tag = z.infer<typeof TagSchema>;

/** Input for {@link createTag}. `color` must be `#RRGGBB`. Omit optional keys rather than passing `undefined`. */
export type CreateTagInput = { name: string; color?: string };

/**
 * Creates a new {@link Tag} with a generated ID and timestamps.
 *
 * @remarks
 * `id` = `asTagId(ctx.ids.generate())`; `createdAt` = `updatedAt` = one `ctx.clock.now()` call.
 * Validated by {@link TagSchema}. Calls `ctx.clock.now()` and `ctx.ids.generate()` once each, even when
 * validation fails.
 *
 * @param input - See {@link CreateTagInput}.
 * @param ctx - Clock and ID source.
 * @returns `ok(tag)` or `err` with code `VALIDATION_FAILED` (e.g. empty name, bad color).
 *
 * @example
 * ```ts
 * const r = createTag({ name: "fragile", color: "#ff0000" }, defaultContext);
 * ```
 */
export function createTag(input: CreateTagInput, ctx: OpContext): Result<Tag> {
  const now = ctx.clock.now();
  return parseWith(TagSchema, {
    ...input,
    id: asTagId(ctx.ids.generate()),
    createdAt: now,
    updatedAt: now,
  });
}
