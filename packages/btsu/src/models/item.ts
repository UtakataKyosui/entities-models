import type { OpContext, Result } from "@utakatakyosui/utils-core";
import {
  type Attributes,
  AttributesSchema,
  domainError,
  dropUndefined,
  err,
  type IsoDate,
  IsoDateSchema,
  MoneySchema,
  parseWith,
  TimestampSchema,
} from "@utakatakyosui/utils-core";
import { z } from "zod";
import { FreeTextSchema, NameSchema } from "./common.js";
import {
  asItemId,
  type CategoryId,
  CategoryIdSchema,
  ItemIdSchema,
  LocationIdSchema,
  type TagId,
  TagIdSchema,
} from "./ids.js";

/**
 * All {@link ItemStatus} values, in a stable order (useful for UI pickers and exhaustive loops).
 *
 * @remarks
 * - `"active"` — owned and in use/stock; the only status in which quantity can be changed.
 * - `"lent"` — lent out; has exactly one open {@link Loan}. Enter/leave only via core `lendItem` / `returnItem`;
 *   {@link createItem} rejects it.
 * - `"lost"` — missing; can be set back to `"active"`.
 * - `"disposed"` — thrown away, sold or given away. Terminal: no transition out.
 * - `"archived"` — kept as a record but hidden from normal use; can be set back to `"active"`.
 *
 * Allowed transitions are defined by `ALLOWED_TRANSITIONS` / `canTransition` in `@utakatakyosui/btsu/core`.
 */
export const ITEM_STATUSES = [
  "active",
  "lent",
  "lost",
  "disposed",
  "archived",
] as const;
/** Schema for {@link ItemStatus}. */
export const ItemStatusSchema = z.enum(ITEM_STATUSES);
/**
 * Lifecycle status of an {@link Item}: `"active" | "lent" | "lost" | "disposed" | "archived"`.
 * See {@link ITEM_STATUSES} for the meaning of each value.
 */
export type ItemStatus = z.infer<typeof ItemStatusSchema>;

/** Schema for {@link PurchaseInfo}. All fields optional; parsed output is frozen. */
export const PurchaseInfoSchema = z
  .object({
    date: IsoDateSchema.exactOptional(),
    price: MoneySchema.exactOptional(),
    store: NameSchema.exactOptional(),
  })
  .readonly();
/**
 * How an item was acquired. Every field is optional (omit the key; explicit `undefined` is rejected).
 *
 * @remarks
 * - `date` — purchase date, {@link IsoDate} `YYYY-MM-DD`.
 * - `price` — {@link Money}, integer minor units (JPY 1500 → `1500`, USD 12.34 → `1234`).
 * - `store` — shop name, trimmed, 1..200 chars.
 */
export type PurchaseInfo = z.infer<typeof PurchaseInfoSchema>;

const QuantitySchema = z.number().nonnegative(); // z.number() already rejects NaN/±Infinity

/**
 * Schema for {@link Item}. Validates and normalizes untrusted item data; prefer {@link parseItem},
 * which wraps it in a {@link Result}.
 *
 * @remarks
 * Output: unknown keys stripped, `name` / `purchase.store` trimmed, object and nested arrays/objects frozen.
 * Optional fields use `exactOptional`: an explicit `undefined` is rejected, omit the key instead.
 * `ItemSchema.parse` throws on invalid input; use {@link parseItem} or `safeParse` to avoid throwing.
 * Field rules are listed on {@link Item}.
 */
export const ItemSchema = z
  .object({
    id: ItemIdSchema,
    name: NameSchema,
    description: FreeTextSchema.exactOptional(),
    categoryId: CategoryIdSchema.exactOptional(),
    locationId: LocationIdSchema.exactOptional(),
    tagIds: z
      .array(TagIdSchema)
      .readonly()
      .refine((ids) => new Set(ids).size === ids.length, {
        message: "tagIds must not contain duplicates",
      }),
    quantity: QuantitySchema,
    unit: z.string().min(1).max(20).exactOptional(),
    /** Low-stock threshold (the item is low when quantity ≤ minQuantity). */
    minQuantity: QuantitySchema.exactOptional(),
    status: ItemStatusSchema,
    purchase: PurchaseInfoSchema.exactOptional(),
    expiresAt: IsoDateSchema.exactOptional(),
    notes: FreeTextSchema.exactOptional(),
    attributes: AttributesSchema.exactOptional(),
    createdAt: TimestampSchema,
    updatedAt: TimestampSchema,
  })
  .readonly();
/**
 * A physical belonging or consumable tracked by the app. Deeply readonly and frozen at runtime;
 * never mutate, build a new object (via {@link updateItem} or core operations).
 *
 * @remarks
 * Optional fields (`?`) are either present with a valid value or the key is absent; never `undefined`.
 *
 * When an OpenAPI response exposes an `Item` directly, use {@link ItemSchema} to check the field
 * types and constraints. The required fields are `id`, `name`, `tagIds`, `quantity`, `status`,
 * `createdAt`, and `updatedAt`. Keep existing API contracts by mapping their payloads to this shape
 * before validating them with {@link parseItem}. Use {@link CreateItemInput} as the target shape
 * for creation requests so {@link createItem} can generate the ID and timestamps.
 *
 * - `id` — {@link ItemId}.
 * - `name` — trimmed, 1..200 chars.
 * - `description?`, `notes?` — free text, ≤ 2000 chars.
 * - `categoryId?` — {@link CategoryId}; absent = uncategorized. Existence is not checked here.
 * - `locationId?` — {@link LocationId}; absent = location unknown. Change via core `moveItem`, not {@link updateItem}.
 * - `tagIds` — {@link TagId}s, no duplicates (rejected, not deduplicated). Always present (may be empty).
 * - `quantity` — finite number ≥ 0; decimals allowed (e.g. 0.5 for litres), never rounded.
 *   Change via core `adjustQuantity` / `setQuantity` / `consume` / `restock`, not {@link updateItem}.
 * - `unit?` — free-form unit label, 1..20 chars, e.g. `"pcs"`, `"ml"`. Not trimmed.
 * - `minQuantity?` — finite number ≥ 0; low-stock threshold (low when `quantity ≤ minQuantity`).
 *   Absent = core `lowStock` falls back to its `defaultThreshold` argument.
 * - `status` — {@link ItemStatus}. Change via core `changeStatus` / `lendItem` / `returnItem` / `disposeItem`.
 * - `purchase?` — {@link PurchaseInfo}.
 * - `expiresAt?` — {@link IsoDate} (date only, `YYYY-MM-DD`), e.g. best-before date.
 * - `attributes?` — {@link Attributes}, custom user-defined fields.
 * - `createdAt`, `updatedAt` — {@link Timestamp}s set from the injected {@link Clock}.
 */
export type Item = z.infer<typeof ItemSchema>;

/** Optional keys that also accept an explicit `undefined`, which means "absent". */
type OrUndefined<T> = { [K in keyof T]?: T[K] | undefined };

type OptionalItemFields = OrUndefined<
  Pick<
    Item,
    | "description"
    | "categoryId"
    | "locationId"
    | "unit"
    | "minQuantity"
    | "purchase"
    | "expiresAt"
    | "notes"
    | "attributes"
  >
>;

/**
 * Input for {@link createItem}: `name` plus any optional {@link Item} field.
 *
 * @remarks
 * `id`, `createdAt` and `updatedAt` are generated. An explicit `undefined` means "absent", the same as
 * omitting the key: `quantity: undefined` falls back to the default 1, and an optional field set to
 * `undefined` is left out of the item.
 */
export type CreateItemInput = OptionalItemFields & {
  /** Trimmed; 1..200 chars after trimming. */
  name: string;
  /** Default 1. */
  quantity?: number | undefined;
  /** Default "active". `"lent"` is rejected: lend an active item with core `lendItem`. */
  status?: Exclude<ItemStatus, "lent"> | undefined;
  /** Default []. */
  tagIds?: readonly TagId[] | undefined;
};

/** Item fields supplied by the caller of {@link createItem} (everything except the generated ones). */
const ItemInputSchema = ItemSchema.unwrap().omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

/** Item fields checked by {@link updateItem} before the clock is read (everything except `updatedAt`). */
const ItemWithoutUpdatedAtSchema = ItemSchema.unwrap().omit({
  updatedAt: true,
});

function lentWithoutLoan(): Result<never> {
  const message =
    'status "lent" requires an open loan; create the item as "active" and call lendItem';
  return err(
    domainError("VALIDATION_FAILED", `✖ ${message}\n  → at status`, {
      issues: [{ code: "custom", path: ["status"], message }],
    }),
  );
}

/**
 * Creates a new {@link Item} with a generated ID and timestamps.
 *
 * @remarks
 * - `id` = `asItemId(ctx.ids.generate())`; `createdAt` = `updatedAt` = one `ctx.clock.now()` call.
 * - Defaults: `quantity` 1, `status` `"active"`, `tagIds` `[]`. Keys whose value is `undefined` are treated as
 *   absent, so they fall back to the default (or are left out of the item).
 * - The caller's fields are validated first. On failure `VALIDATION_FAILED` is returned and neither
 *   `ctx.ids.generate()` nor `ctx.clock.now()` is called.
 * - `status: "lent"` is rejected with `VALIDATION_FAILED` (`details.issues[0].path` is `["status"]`): a lent item
 *   needs an open {@link Loan}, which only core `lendItem` creates. Create the item as `"active"`, then lend it.
 *   {@link parseItem} still accepts stored items that are `"lent"` without a loan.
 * - On success the item is validated by {@link ItemSchema}: names trimmed, unknown keys stripped, output frozen.
 * - Side effects: calls `ctx.ids.generate()` and `ctx.clock.now()` exactly once each, only after the input is valid.
 *   If the injected clock or ID generator returns an invalid value, `VALIDATION_FAILED` is returned after those calls.
 *
 * @param input - Item fields; see {@link CreateItemInput}.
 * @param ctx - Clock and ID source: {@link defaultContext} in apps, {@link fixedClock} + {@link sequentialIdGenerator} in tests.
 * @returns `ok(item)`, or `err` with code `VALIDATION_FAILED` (e.g. empty name, negative quantity,
 *   duplicate tagIds, `status: "lent"`).
 *
 * @example
 * ```ts
 * const r = createItem({ name: "AA battery", quantity: 8, unit: "pcs", minQuantity: 4 }, defaultContext);
 * if (r.ok) console.log(r.value.id, r.value.status); // "<uuid>" "active"
 * ```
 */
export function createItem(
  input: CreateItemInput,
  ctx: OpContext,
): Result<Item> {
  const candidate = {
    quantity: 1,
    status: "active",
    tagIds: [],
    ...dropUndefined(input),
  };
  const checked = parseWith(ItemInputSchema, candidate);
  if (!checked.ok) return checked;
  if (candidate.status === "lent") return lentWithoutLoan();
  const id = asItemId(ctx.ids.generate());
  const now = ctx.clock.now();
  return parseWith(ItemSchema, {
    ...candidate,
    id,
    createdAt: now,
    updatedAt: now,
  });
}

/**
 * Changes for {@link updateItem}: descriptive fields only.
 *
 * @remarks
 * Per key: absent (or `undefined`) = keep the current value; `null` = remove the field; a value = set it.
 * `name` and `tagIds` are required on {@link Item}, so they cannot be `null`.
 * `quantity`, `status` and `locationId` are not patchable; use the `@utakatakyosui/btsu/core` operations
 * (`adjustQuantity`, `setQuantity`, `consume`, `restock`, `changeStatus`, `lendItem`, `returnItem`, `disposeItem`, `moveItem`),
 * which also emit a {@link StockMovement}.
 */
export type ItemPatch = {
  name?: string | undefined;
  description?: string | null | undefined;
  categoryId?: CategoryId | null | undefined;
  tagIds?: readonly TagId[] | undefined;
  unit?: string | null | undefined;
  minQuantity?: number | null | undefined;
  purchase?: PurchaseInfo | null | undefined;
  expiresAt?: IsoDate | null | undefined;
  notes?: string | null | undefined;
  attributes?: Attributes | null | undefined;
};

const PATCH_KEYS = [
  "name",
  "description",
  "categoryId",
  "tagIds",
  "unit",
  "minQuantity",
  "purchase",
  "expiresAt",
  "notes",
  "attributes",
] as const satisfies readonly (keyof ItemPatch)[];

/**
 * Returns a copy of `item` with descriptive fields changed according to `patch`.
 *
 * @remarks
 * - Per key: absent or `undefined` = keep; `null` = remove the key; a value = set (see {@link ItemPatch}).
 *   {@link createItem} follows the same rule: an explicit `undefined` there means "absent" (use the default).
 * - Keys outside {@link ItemPatch} (e.g. `quantity`, `status`, `locationId`, `id`) are silently ignored.
 * - The patched item is validated first. On failure `VALIDATION_FAILED` is returned and `ctx.clock.now()`
 *   is not called. Otherwise `updatedAt` = `ctx.clock.now()` (called once); `createdAt` is kept.
 *   `ctx.ids` is not used.
 * - The result is validated by {@link ItemSchema}; `item` is not mutated.
 * - `updatedAt` changes even if the patch changes nothing; no `NO_CHANGE` error is returned.
 *
 * @param item - The current item.
 * @param patch - Fields to change.
 * @param ctx - Clock source (only `ctx.clock` is used).
 * @returns `ok(updatedItem)`, or `err` with code `VALIDATION_FAILED` (e.g. empty name, duplicate tagIds).
 *
 * @example
 * ```ts
 * declare const item: Item;
 * const r = updateItem(item, { name: "AAA battery", notes: null }, defaultContext); // rename, clear notes
 * ```
 */
export function updateItem(
  item: Item,
  patch: ItemPatch,
  ctx: OpContext,
): Result<Item> {
  const next: Record<string, unknown> = { ...item };
  for (const key of PATCH_KEYS) {
    if (!Object.hasOwn(patch, key)) continue;
    const value = patch[key];
    if (value === null) delete next[key];
    else if (value !== undefined) next[key] = value;
  }
  const checked = parseWith(ItemWithoutUpdatedAtSchema, next);
  if (!checked.ok) return checked;
  return parseWith(ItemSchema, { ...next, updatedAt: ctx.clock.now() });
}
