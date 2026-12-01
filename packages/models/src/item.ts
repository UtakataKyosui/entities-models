import { z } from "zod";
import {
  type Attributes,
  AttributesSchema,
  FreeTextSchema,
  type IsoDate,
  IsoDateSchema,
  MoneySchema,
  NameSchema,
  TimestampSchema,
} from "./common.js";
import type { OpContext } from "./deps.js";
import {
  asItemId,
  type CategoryId,
  CategoryIdSchema,
  ItemIdSchema,
  LocationIdSchema,
  type TagId,
  TagIdSchema,
} from "./ids.js";
import type { Result } from "./result.js";
import { parseWith } from "./validate.js";

/**
 * All {@link ItemStatus} values, in a stable order (useful for UI pickers and exhaustive loops).
 *
 * @remarks
 * - `"active"` — owned and in use/stock; the only status in which quantity can be changed.
 * - `"lent"` — lent out; has exactly one open {@link Loan}. Enter/leave only via core `lendItem` / `returnItem`.
 * - `"lost"` — missing; can be set back to `"active"`.
 * - `"disposed"` — thrown away, sold or given away. Terminal: no transition out.
 * - `"archived"` — kept as a record but hidden from normal use; can be set back to `"active"`.
 *
 * Allowed transitions are defined by `ALLOWED_TRANSITIONS` / `canTransition` in `@entities-models/core`.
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

type OptionalItemFields = Partial<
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
 * `id`, `createdAt` and `updatedAt` are generated. To use a default, omit the key; passing
 * `undefined` (e.g. `quantity: undefined`) fails validation instead of falling back to the default.
 */
export type CreateItemInput = OptionalItemFields & {
  /** Trimmed; 1..200 chars after trimming. */
  name: string;
  /** Default 1. */
  quantity?: number;
  /** Default "active". */
  status?: ItemStatus;
  /** Default []. */
  tagIds?: readonly TagId[];
};

/**
 * Creates a new {@link Item} with a generated ID and timestamps.
 *
 * @remarks
 * - `id` = `asItemId(ctx.ids.generate())`; `createdAt` = `updatedAt` = one `ctx.clock.now()` call.
 * - Defaults: `quantity` 1, `status` `"active"`, `tagIds` `[]`.
 * - The result is validated by {@link ItemSchema}: names trimmed, unknown keys stripped, output frozen.
 * - Side effects: calls `ctx.ids.generate()` and `ctx.clock.now()` exactly once each, even when validation fails.
 *
 * @param input - Item fields; see {@link CreateItemInput}.
 * @param ctx - Clock and ID source: {@link defaultContext} in apps, {@link fixedClock} + {@link sequentialIdGenerator} in tests.
 * @returns `ok(item)`, or `err` with code `VALIDATION_FAILED` (e.g. empty name, negative quantity,
 *   duplicate tagIds, explicit `undefined` field).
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
  const id = asItemId(ctx.ids.generate());
  const now = ctx.clock.now();
  return parseWith(ItemSchema, {
    quantity: 1,
    status: "active",
    tagIds: [],
    ...input,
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
 * `quantity`, `status` and `locationId` are not patchable; use the `@entities-models/core` operations
 * (`adjustQuantity`, `setQuantity`, `consume`, `restock`, `changeStatus`, `lendItem`, `returnItem`, `disposeItem`, `moveItem`),
 * which also emit a {@link StockMovement}.
 */
export type ItemPatch = {
  name?: string;
  description?: string | null;
  categoryId?: CategoryId | null;
  tagIds?: readonly TagId[];
  unit?: string | null;
  minQuantity?: number | null;
  purchase?: PurchaseInfo | null;
  expiresAt?: IsoDate | null;
  notes?: string | null;
  attributes?: Attributes | null;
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
 *   Note the asymmetry with {@link createItem}, where an explicit `undefined` fails validation.
 * - Keys outside {@link ItemPatch} (e.g. `quantity`, `status`, `locationId`, `id`) are silently ignored.
 * - `updatedAt` = `ctx.clock.now()` (called once, even when validation fails); `createdAt` is kept.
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
  next.updatedAt = ctx.clock.now();
  return parseWith(ItemSchema, next);
}
