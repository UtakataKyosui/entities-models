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

export const ITEM_STATUSES = [
  "active",
  "lent",
  "lost",
  "disposed",
  "archived",
] as const;
export const ItemStatusSchema = z.enum(ITEM_STATUSES);
export type ItemStatus = z.infer<typeof ItemStatusSchema>;

export const PurchaseInfoSchema = z
  .object({
    date: IsoDateSchema.exactOptional(),
    price: MoneySchema.exactOptional(),
    store: NameSchema.exactOptional(),
  })
  .readonly();
export type PurchaseInfo = z.infer<typeof PurchaseInfoSchema>;

const QuantitySchema = z.number().nonnegative(); // z.number() already rejects NaN/±Infinity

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
    /** Low-stock threshold. */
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

export type CreateItemInput = OptionalItemFields & {
  name: string;
  /** Default 1. */
  quantity?: number;
  /** Default "active". */
  status?: ItemStatus;
  /** Default []. */
  tagIds?: readonly TagId[];
};

/**
 * id = asItemId(ctx.ids.generate()); createdAt = updatedAt = one ctx.clock.now() call.
 * The result is validated by ItemSchema (names are trimmed, unknown keys stripped) → VALIDATION_FAILED on failure.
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

/** Descriptive fields only. quantity, status and locationId are changed via core/stock. */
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
 * A key absent from `patch` keeps the current value; `null` removes the key; any other value sets it.
 * Keys outside ItemPatch are ignored. updatedAt = ctx.clock.now(). The result is validated by ItemSchema.
 * `item` is not mutated.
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
