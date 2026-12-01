import { z } from "zod";
import { TimestampSchema } from "./common.js";
import type { OpContext } from "./deps.js";
import { asTagId, TagIdSchema } from "./ids.js";
import type { Result } from "./result.js";
import { dropUndefined, parseWith } from "./validate.js";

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

/**
 * Input for {@link createTag}. `color` must be `#RRGGBB`. `color: undefined` is treated as absent
 * (same as omitting it).
 */
export type CreateTagInput = { name: string; color?: string | undefined };

/** Tag fields supplied by the caller of {@link createTag} (everything except the generated ones). */
const TagInputSchema = TagSchema.unwrap().omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

/**
 * Creates a new {@link Tag} with a generated ID and timestamps.
 *
 * @remarks
 * `id` = `asTagId(ctx.ids.generate())`; `createdAt` = `updatedAt` = one `ctx.clock.now()` call.
 * Keys whose value is `undefined` are treated as absent. The input is validated first: on failure
 * `VALIDATION_FAILED` is returned and neither `ctx.clock.now()` nor `ctx.ids.generate()` is called.
 * Otherwise each is called once and the result is validated by {@link TagSchema} (an invalid injected
 * clock or ID value still yields `VALIDATION_FAILED` after those calls).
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
  const candidate = dropUndefined(input);
  const checked = parseWith(TagInputSchema, candidate);
  if (!checked.ok) return checked;
  const now = ctx.clock.now();
  return parseWith(TagSchema, {
    ...candidate,
    id: asTagId(ctx.ids.generate()),
    createdAt: now,
    updatedAt: now,
  });
}
