import { z } from "zod";

/**
 * Schema for {@link ItemId}: a non-empty string, branded. Any non-empty string is accepted (UUID not required).
 *
 * @remarks
 * For untrusted input prefer `parseWith(ItemIdSchema, s)`, which returns a {@link Result};
 * `ItemIdSchema.parse` throws on invalid input.
 */
export const ItemIdSchema = z.string().min(1).brand("ItemId");
/** Schema for {@link CategoryId}: a non-empty string, branded. See {@link ItemIdSchema}. */
export const CategoryIdSchema = z.string().min(1).brand("CategoryId");
/** Schema for {@link LocationId}: a non-empty string, branded. See {@link ItemIdSchema}. */
export const LocationIdSchema = z.string().min(1).brand("LocationId");
/** Schema for {@link TagId}: a non-empty string, branded. See {@link ItemIdSchema}. */
export const TagIdSchema = z.string().min(1).brand("TagId");
/** Schema for {@link LoanId}: a non-empty string, branded. See {@link ItemIdSchema}. */
export const LoanIdSchema = z.string().min(1).brand("LoanId");
/** Schema for {@link MovementId}: a non-empty string, branded. See {@link ItemIdSchema}. */
export const MovementIdSchema = z.string().min(1).brand("MovementId");

/**
 * ID of an {@link Item}. A branded string: a plain `string` or another entity's ID is not assignable.
 * Obtain one from an entity (`item.id`), from {@link ItemIdSchema} / {@link parseItem}, or via {@link asItemId}.
 */
export type ItemId = z.infer<typeof ItemIdSchema>;
/** ID of a {@link Category}. Branded string; see {@link ItemId}. */
export type CategoryId = z.infer<typeof CategoryIdSchema>;
/** ID of a {@link Location}. Branded string; see {@link ItemId}. */
export type LocationId = z.infer<typeof LocationIdSchema>;
/** ID of a {@link Tag}. Branded string; see {@link ItemId}. */
export type TagId = z.infer<typeof TagIdSchema>;
/** ID of a {@link Loan}. Branded string; see {@link ItemId}. */
export type LoanId = z.infer<typeof LoanIdSchema>;
/** ID of a {@link StockMovement}. Branded string; see {@link ItemId}. */
export type MovementId = z.infer<typeof MovementIdSchema>;

/**
 * Brands a string as {@link ItemId} without any runtime check (not even non-empty).
 *
 * @remarks
 * Use only for strings you already trust (e.g. your own DB primary keys, test literals).
 * For untrusted input use `parseWith(ItemIdSchema, s)` or validate the whole entity with {@link parseItem}.
 *
 * @param s - The raw ID string.
 * @returns `s`, typed as {@link ItemId}.
 *
 * @example
 * ```ts
 * const id = asItemId("item-1");
 * ```
 */
export const asItemId = (s: string): ItemId => s as ItemId;
/**
 * Brands a string as {@link CategoryId} without any runtime check. See {@link asItemId} for when to use it;
 * validate untrusted input with `parseWith(CategoryIdSchema, s)`.
 */
export const asCategoryId = (s: string): CategoryId => s as CategoryId;
/**
 * Brands a string as {@link LocationId} without any runtime check. See {@link asItemId} for when to use it;
 * validate untrusted input with `parseWith(LocationIdSchema, s)`.
 */
export const asLocationId = (s: string): LocationId => s as LocationId;
/**
 * Brands a string as {@link TagId} without any runtime check. See {@link asItemId} for when to use it;
 * validate untrusted input with `parseWith(TagIdSchema, s)`.
 */
export const asTagId = (s: string): TagId => s as TagId;
/**
 * Brands a string as {@link LoanId} without any runtime check. See {@link asItemId} for when to use it;
 * validate untrusted input with `parseWith(LoanIdSchema, s)`.
 */
export const asLoanId = (s: string): LoanId => s as LoanId;
/**
 * Brands a string as {@link MovementId} without any runtime check. See {@link asItemId} for when to use it;
 * validate untrusted input with `parseWith(MovementIdSchema, s)`.
 */
export const asMovementId = (s: string): MovementId => s as MovementId;
