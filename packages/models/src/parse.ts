import { type Category, CategorySchema } from "./category.js";
import { type Item, ItemSchema } from "./item.js";
import { type Loan, LoanSchema } from "./loan.js";
import { type Location, LocationSchema } from "./location.js";
import { type StockMovement, StockMovementSchema } from "./movement.js";
import type { Result } from "./result.js";
import { type Tag, TagSchema } from "./tag.js";
import { parseWith } from "./validate.js";

export { parseWith };

export const parseItem = (input: unknown): Result<Item> =>
  parseWith(ItemSchema, input);
export const parseCategory = (input: unknown): Result<Category> =>
  parseWith(CategorySchema, input);
export const parseLocation = (input: unknown): Result<Location> =>
  parseWith(LocationSchema, input);
export const parseTag = (input: unknown): Result<Tag> =>
  parseWith(TagSchema, input);
export const parseLoan = (input: unknown): Result<Loan> =>
  parseWith(LoanSchema, input);
export const parseStockMovement = (input: unknown): Result<StockMovement> =>
  parseWith(StockMovementSchema, input);
