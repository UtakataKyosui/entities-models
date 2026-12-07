import {
  AttributesSchema,
  frozen,
  IsoDateSchema,
  MoneySchema,
  TimestampSchema,
} from "@utakatakyosui/utils-core/valibot";
import * as v from "valibot";
import {
  asCategoryId,
  asItemId,
  asLoanId,
  asLocationId,
  asMovementId,
  asTagId,
  type CategoryId,
  type ItemId,
  type LoanId,
  type LocationId,
  type MovementId,
  type TagId,
} from "./models/ids.js";
import { ITEM_STATUSES } from "./models/item.js";

export {
  AttributesSchema,
  AttributeValueSchema,
  CurrencyCodeSchema,
  IsoDateSchema,
  MoneySchema,
  TimestampSchema,
} from "@utakatakyosui/utils-core/valibot";

const idSchema = <T extends string>(brand: (s: string) => T) =>
  v.pipe(v.string(), v.minLength(1), v.transform(brand));

/** Valibot version of `ItemIdSchema`: a non-empty string, branded as {@link ItemId}. */
export const ItemIdSchema: v.GenericSchema<string, ItemId> = idSchema(asItemId);
/** Valibot version of `CategoryIdSchema`. */
export const CategoryIdSchema: v.GenericSchema<string, CategoryId> =
  idSchema(asCategoryId);
/** Valibot version of `LocationIdSchema`. */
export const LocationIdSchema: v.GenericSchema<string, LocationId> =
  idSchema(asLocationId);
/** Valibot version of `TagIdSchema`. */
export const TagIdSchema: v.GenericSchema<string, TagId> = idSchema(asTagId);
/** Valibot version of `LoanIdSchema`. */
export const LoanIdSchema: v.GenericSchema<string, LoanId> = idSchema(asLoanId);
/** Valibot version of `MovementIdSchema`. */
export const MovementIdSchema: v.GenericSchema<string, MovementId> =
  idSchema(asMovementId);

const NameSchema = v.pipe(
  v.string(),
  v.trim(),
  v.minLength(1),
  v.maxLength(200),
);
const FreeTextSchema = v.pipe(v.string(), v.maxLength(2000));
const QuantitySchema = v.pipe(v.number(), v.finite(), v.minValue(0));

/** Valibot version of `ItemStatusSchema`. */
export const ItemStatusSchema = v.picklist(ITEM_STATUSES);

/** Valibot version of `PurchaseInfoSchema`; output is frozen. */
export const PurchaseInfoSchema = frozen(
  v.object({
    date: v.exactOptional(IsoDateSchema),
    price: v.exactOptional(MoneySchema),
    store: v.exactOptional(NameSchema),
  }),
);

/** Valibot version of `ItemSchema`; unknown keys are stripped and output is frozen. */
export const ItemSchema = frozen(
  v.object({
    id: ItemIdSchema,
    name: NameSchema,
    description: v.exactOptional(FreeTextSchema),
    categoryId: v.exactOptional(CategoryIdSchema),
    locationId: v.exactOptional(LocationIdSchema),
    tagIds: frozen(
      v.pipe(
        v.array(TagIdSchema),
        v.check(
          (ids) => new Set(ids).size === ids.length,
          "tagIds must not contain duplicates",
        ),
      ),
    ),
    quantity: QuantitySchema,
    unit: v.exactOptional(v.pipe(v.string(), v.minLength(1), v.maxLength(20))),
    minQuantity: v.exactOptional(QuantitySchema),
    status: ItemStatusSchema,
    purchase: v.exactOptional(PurchaseInfoSchema),
    expiresAt: v.exactOptional(IsoDateSchema),
    notes: v.exactOptional(FreeTextSchema),
    attributes: v.exactOptional(AttributesSchema),
    createdAt: TimestampSchema,
    updatedAt: TimestampSchema,
  }),
);

/** Valibot version of `CategorySchema`; unknown keys are stripped and output is frozen. */
export const CategorySchema = frozen(
  v.object({
    id: CategoryIdSchema,
    name: NameSchema,
    parentId: v.exactOptional(CategoryIdSchema),
    description: v.exactOptional(FreeTextSchema),
    createdAt: TimestampSchema,
    updatedAt: TimestampSchema,
  }),
);

/** Valibot version of `LocationSchema`; unknown keys are stripped and output is frozen. */
export const LocationSchema = frozen(
  v.object({
    id: LocationIdSchema,
    name: NameSchema,
    parentId: v.exactOptional(LocationIdSchema),
    description: v.exactOptional(FreeTextSchema),
    createdAt: TimestampSchema,
    updatedAt: TimestampSchema,
  }),
);

/** Valibot version of `TagSchema`; unknown keys are stripped and output is frozen. */
export const TagSchema = frozen(
  v.object({
    id: TagIdSchema,
    name: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(50)),
    color: v.exactOptional(v.pipe(v.string(), v.regex(/^#[0-9a-fA-F]{6}$/))),
    createdAt: TimestampSchema,
    updatedAt: TimestampSchema,
  }),
);

/** Valibot version of `LoanSchema`; unknown keys are stripped and output is frozen. */
export const LoanSchema = frozen(
  v.object({
    id: LoanIdSchema,
    itemId: ItemIdSchema,
    borrower: NameSchema,
    lentAt: TimestampSchema,
    dueAt: v.exactOptional(TimestampSchema),
    returnedAt: v.exactOptional(TimestampSchema),
    notes: v.exactOptional(FreeTextSchema),
  }),
);

const movementBase = {
  id: MovementIdSchema,
  itemId: ItemIdSchema,
  at: TimestampSchema,
  reason: v.exactOptional(FreeTextSchema),
};

/** Valibot version of `QuantityChangeCauseSchema`. */
export const QuantityChangeCauseSchema = v.picklist([
  "adjust",
  "consume",
  "restock",
]);

const quantityChanged = v.object({
  ...movementBase,
  type: v.literal("quantity_changed"),
  cause: QuantityChangeCauseSchema,
  before: v.pipe(v.number(), v.finite()),
  after: v.pipe(v.number(), v.finite()),
  delta: v.pipe(v.number(), v.finite()),
});
const moved = v.object({
  ...movementBase,
  type: v.literal("moved"),
  from: v.exactOptional(LocationIdSchema),
  to: v.exactOptional(LocationIdSchema),
});
const statusChanged = v.object({
  ...movementBase,
  type: v.literal("status_changed"),
  from: ItemStatusSchema,
  to: ItemStatusSchema,
  loanId: v.exactOptional(LoanIdSchema),
});

/** Valibot version of `QuantityChangedSchema`; output is frozen. */
export const QuantityChangedSchema = frozen(quantityChanged);
/** Valibot version of `MovedSchema`; output is frozen. */
export const MovedSchema = frozen(moved);
/** Valibot version of `StatusChangedSchema`; output is frozen. */
export const StatusChangedSchema = frozen(statusChanged);

/** Valibot version of `StockMovementSchema`: a variant on `type`; output is frozen. */
export const StockMovementSchema = frozen(
  v.variant("type", [quantityChanged, moved, statusChanged]),
);
