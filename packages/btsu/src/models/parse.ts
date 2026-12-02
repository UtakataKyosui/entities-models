import { parseWith, type Result } from "@utakatakyosui/utils-core";
import { type Category, CategorySchema } from "./category.js";
import { type Item, ItemSchema } from "./item.js";
import { type Loan, LoanSchema } from "./loan.js";
import { type Location, LocationSchema } from "./location.js";
import { type StockMovement, StockMovementSchema } from "./movement.js";
import { type Tag, TagSchema } from "./tag.js";

export { parseWith, parseWithAsync } from "@utakatakyosui/utils-core";

/**
 * Validates untrusted data (JSON from storage, an API, user input) as an {@link Item}.
 *
 * @remarks
 * Use this, not a cast, at every trust boundary. Unknown keys are stripped, names trimmed and the
 * result frozen. Explicit `undefined` in an optional field is rejected. No side effects.
 *
 * Map API payloads or database rows to the {@link ItemSchema} shape before calling this function.
 * For example, rename `created_at` to `createdAt`, convert a `Date` with `toISOString()`, and
 * omit keys for optional fields when SQL `NULL` represents an unset value.
 *
 * @param input - Untrusted data.
 * @returns `ok(item)` or `err(VALIDATION_FAILED)` with `details.issues`.
 *
 * @example
 * ```ts
 * const r = parseItem(JSON.parse(stored));
 * if (!r.ok) throw new Error(r.error.message);
 * const item: Item = r.value;
 * ```
 */
export const parseItem = (input: unknown): Result<Item> =>
  parseWith(ItemSchema, input);
/** Validates untrusted data as a {@link Category}. Same behavior as {@link parseItem}. */
export const parseCategory = (input: unknown): Result<Category> =>
  parseWith(CategorySchema, input);
/** Validates untrusted data as a {@link Location}. Same behavior as {@link parseItem}. */
export const parseLocation = (input: unknown): Result<Location> =>
  parseWith(LocationSchema, input);
/** Validates untrusted data as a {@link Tag}. Same behavior as {@link parseItem}. */
export const parseTag = (input: unknown): Result<Tag> =>
  parseWith(TagSchema, input);
/** Validates untrusted data as a {@link Loan}. Same behavior as {@link parseItem}. */
export const parseLoan = (input: unknown): Result<Loan> =>
  parseWith(LoanSchema, input);
/**
 * Validates untrusted data as a {@link StockMovement} (any variant, selected by `type`).
 * Same behavior as {@link parseItem}.
 */
export const parseStockMovement = (input: unknown): Result<StockMovement> =>
  parseWith(StockMovementSchema, input);
