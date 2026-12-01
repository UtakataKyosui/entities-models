/**
 * Entity types, zod runtime schemas and factories for an item (belongings) management app
 * (root entry point `entities-models`). Pure data layer: no I/O. Stock/lifecycle operations, queries,
 * trees and repositories live in the `entities-models/core` entry point, which builds on this one.
 *
 * @remarks
 * Entities (each has `XSchema`, type `X`, and `parseX`):
 * - {@link Item} — a belonging or consumable with quantity, status, location, category and tags.
 * - {@link Category}, {@link Location} — hierarchical (`parentId`; absent = root).
 * - {@link Tag} — flat label.
 * - {@link Loan} — one lending of an item (created by core).
 * - {@link StockMovement} — append-only history event (created by core).
 *
 * Conventions:
 * - IDs are branded strings ({@link ItemId}, ...). Get them from entities or parsers; {@link asItemId}
 *   and friends are unchecked casts for already-trusted strings.
 * - Instants are {@link Timestamp} strings in exact `toISOString()` format (`2026-01-02T03:04:05.678Z`);
 *   calendar dates are {@link IsoDate} (`YYYY-MM-DD`). Money is integer minor units ({@link Money}).
 * - Optional fields are omitted, never `undefined` (`exactOptionalPropertyTypes`); schemas reject explicit `undefined`.
 * - Entities are deeply readonly and frozen at runtime. Functions never mutate inputs.
 * - Fallible functions return {@link Result} (`{ ok: true, value } | { ok: false, error: DomainError }`)
 *   instead of throwing. Branch on `error.code` ({@link DomainErrorCode}). Small helpers:
 *   {@link map}, {@link andThen}, {@link unwrapOr}, {@link fromPromise}.
 * - Time and IDs are injected through {@link OpContext}: {@link defaultContext} in apps,
 *   {@link fixedClock} + {@link sequentialIdGenerator} in tests.
 * - Validate all untrusted data (storage, network, user input) with `parseItem` etc. before use.
 *
 * @example
 * ```ts
 * import { createItem, defaultContext, parseItem, updateItem } from "entities-models";
 *
 * const created = createItem({ name: "Coffee beans", quantity: 500, unit: "g" }, defaultContext);
 * if (!created.ok) throw new Error(created.error.message);
 *
 * const renamed = updateItem(created.value, { name: "Coffee beans (decaf)" }, defaultContext);
 *
 * // Loading from storage: always validate.
 * const loaded = parseItem(JSON.parse(JSON.stringify(created.value)));
 * if (loaded.ok) console.log(loaded.value.quantity); // 500
 * ```
 *
 * @packageDocumentation
 */

export * from "./category.js";
export {
  type Attributes,
  AttributesSchema,
  type AttributeValue,
  AttributeValueSchema,
  CurrencyCodeSchema,
  type IsoDate,
  IsoDateSchema,
  type Money,
  MoneySchema,
  type Timestamp,
  TimestampSchema,
} from "./common.js";
export * from "./deps.js";
export * from "./errors.js";
export * from "./ids.js";
export * from "./item.js";
export * from "./loan.js";
export * from "./location.js";
export * from "./movement.js";
export * from "./parse.js";
export * from "./result.js";
export * from "./tag.js";
