import { z } from "zod";

export const ItemIdSchema = z.string().min(1).brand("ItemId");
export const CategoryIdSchema = z.string().min(1).brand("CategoryId");
export const LocationIdSchema = z.string().min(1).brand("LocationId");
export const TagIdSchema = z.string().min(1).brand("TagId");
export const LoanIdSchema = z.string().min(1).brand("LoanId");
export const MovementIdSchema = z.string().min(1).brand("MovementId");

export type ItemId = z.infer<typeof ItemIdSchema>;
export type CategoryId = z.infer<typeof CategoryIdSchema>;
export type LocationId = z.infer<typeof LocationIdSchema>;
export type TagId = z.infer<typeof TagIdSchema>;
export type LoanId = z.infer<typeof LoanIdSchema>;
export type MovementId = z.infer<typeof MovementIdSchema>;

/** Unchecked cast. Use a schema to validate untrusted input instead. */
export const asItemId = (s: string): ItemId => s as ItemId;
/** Unchecked cast. */
export const asCategoryId = (s: string): CategoryId => s as CategoryId;
/** Unchecked cast. */
export const asLocationId = (s: string): LocationId => s as LocationId;
/** Unchecked cast. */
export const asTagId = (s: string): TagId => s as TagId;
/** Unchecked cast. */
export const asLoanId = (s: string): LoanId => s as LoanId;
/** Unchecked cast. */
export const asMovementId = (s: string): MovementId => s as MovementId;
