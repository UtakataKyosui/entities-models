import type { OpContext, Result } from "@utakatakyosui/utils-core";
import {
  dropUndefined,
  parseWith,
  TimestampSchema,
} from "@utakatakyosui/utils-core";
import { z } from "zod";
import { asTagId, TagIdSchema } from "./ids.js";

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

/**
 * Changes for {@link updateTag}.
 *
 * @remarks
 * Per key: absent (or `undefined`) = keep the current value; a value = set it. `color: null` removes the
 * color. `name` is required on {@link Tag}, so it cannot be `null`.
 */
export type TagPatch = {
  name?: string | undefined;
  color?: string | null | undefined;
};

/** Tag fields checked by {@link updateTag} before the clock is read (everything except `updatedAt`). */
const TagWithoutUpdatedAtSchema = TagSchema.unwrap().omit({ updatedAt: true });

/**
 * Returns a copy of `tag` with a new name and/or color, keeping `id` and `createdAt`.
 *
 * @remarks
 * - Per key: absent or `undefined` = keep; `color: null` = remove the color; a value = set (see {@link TagPatch}).
 *   Keys outside {@link TagPatch} (e.g. `id`, `createdAt`) are ignored.
 * - The patched tag is validated with the same rules as {@link createTag} (trimmed name of 1..50 chars,
 *   `#RRGGBB` color). On failure `VALIDATION_FAILED` is returned, `ctx.clock.now()` is not called and `tag`
 *   is unchanged. Otherwise `updatedAt` = `ctx.clock.now()` (called once). `ctx.ids` is not used.
 * - Items refer to tags by id, so renaming or recoloring a tag needs no change to `Item.tagIds`.
 * - `updatedAt` changes even if the patch changes nothing; no `NO_CHANGE` error is returned.
 * - `tag` is not mutated.
 *
 * @param tag - The current tag.
 * @param patch - Fields to change.
 * @param ctx - Clock source (only `ctx.clock` is used).
 * @returns `ok(updatedTag)`, or `err` with code `VALIDATION_FAILED` (e.g. empty name, bad color).
 *
 * @example
 * ```ts
 * declare const tag: Tag;
 * const renamed = updateTag(tag, { name: "非常用", color: "#ff8800" }, defaultContext);
 * const plain = updateTag(tag, { color: null }, defaultContext); // remove the color
 * ```
 */
export function updateTag(
  tag: Tag,
  patch: TagPatch,
  ctx: OpContext,
): Result<Tag> {
  const next: Record<string, unknown> = { ...tag };
  if (patch.name !== undefined) next.name = patch.name;
  if (patch.color === null) delete next.color;
  else if (patch.color !== undefined) next.color = patch.color;
  const checked = parseWith(TagWithoutUpdatedAtSchema, next);
  if (!checked.ok) return checked;
  return parseWith(TagSchema, { ...next, updatedAt: ctx.clock.now() });
}
