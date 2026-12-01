import type { Timestamp } from "@utakatakyosui/utils-core";
import {
  type CategoryId,
  ITEM_STATUSES,
  type Item,
  type ItemStatus,
  type Loan,
  type LocationId,
  type TagId,
} from "../models/index.js";

/**
 * Criteria for {@link filterItems}. All present criteria are combined with AND.
 *
 * @remarks
 * Absent criteria and empty arrays are ignored (an empty `status: []` matches everything, not nothing).
 * There is no default status filter: disposed/lost/archived items are included unless you pass `status`.
 */
export type ItemFilter = {
  /** A single status or a list; the item's status must be one of them. */
  readonly status?: ItemStatus | readonly ItemStatus[];
  /**
   * `item.categoryId` must be in the list (exact membership; an item without a category never matches).
   * Subcategories are NOT included: expand the list first with {@link getDescendantIds}
   * (`[id, ...getDescendantIds(categories, id)]`).
   */
  readonly categoryIds?: readonly CategoryId[];
  /**
   * `item.locationId` must be in the list (exact membership; an item without a location never matches).
   * Child locations are NOT included: expand with {@link getDescendantIds} like `categoryIds`.
   */
  readonly locationIds?: readonly LocationId[];
  /** The item must have ALL of these tags. */
  readonly tagIds?: readonly TagId[];
  /** The item must have AT LEAST ONE of these tags. */
  readonly anyTagIds?: readonly TagId[];
  /** Same semantics as {@link searchItems}. A blank string is ignored. */
  readonly text?: string;
  /** Inclusive lower bound on `quantity`. */
  readonly minQuantity?: number;
  /** Inclusive upper bound on `quantity`. */
  readonly maxQuantity?: number;
  /** true: `expiresAt` must be present. false: `expiresAt` must be absent. */
  readonly hasExpiry?: boolean;
};

const DAY_MS = 24 * 60 * 60 * 1000;
const EXCLUDED_FROM_EXPIRY: ReadonlySet<ItemStatus> = new Set<ItemStatus>([
  "disposed",
  "lost",
]);

function normalize(s: string): string {
  return s.normalize("NFKC").toLowerCase();
}

function toTerms(query: string): string[] {
  return normalize(query)
    .split(/\s+/)
    .filter((t) => t.length > 0);
}

/**
 * Searchable text of an item. Fields are joined with "\n": terms never contain whitespace,
 * so a term cannot match across a field boundary.
 */
function haystackOf(item: Item): string {
  const parts: string[] = [item.name];
  if (item.description !== undefined) parts.push(item.description);
  if (item.notes !== undefined) parts.push(item.notes);
  if (item.unit !== undefined) parts.push(item.unit);
  if (item.purchase?.store !== undefined) parts.push(item.purchase.store);
  if (item.attributes !== undefined) {
    for (const value of Object.values(item.attributes)) {
      if (typeof value === "string") parts.push(value);
    }
  }
  return normalize(parts.join("\n"));
}

function matchesTerms(item: Item, terms: readonly string[]): boolean {
  if (terms.length === 0) return true;
  const haystack = haystackOf(item);
  return terms.every((term) => haystack.includes(term));
}

/**
 * Returns the items that match every present criterion of `filter` (AND), in their original order.
 *
 * @remarks
 * Use `filterItems` for structured criteria (status, category, location, tags, quantity range, expiry),
 * optionally combined with `text`. Use {@link searchItems} when you only have a free-text query.
 * `filter.text` behaves exactly like `searchItems`.
 *
 * Absent criteria and empty arrays are ignored. `categoryIds` / `locationIds` are exact matches;
 * expand them with {@link getDescendantIds} to include subtrees. Returns a new array; `items` is not mutated.
 * Sort the result with {@link sortItems} if needed.
 *
 * @param items - Items to filter (typically `await store.items.list()`).
 * @param filter - Criteria; see {@link ItemFilter}.
 * @returns Matching items in input order.
 *
 * @example
 * ```ts
 * const food = asCategoryId("cat-food");
 * const inFood = filterItems(items, {
 *   status: "active",
 *   categoryIds: [food, ...getDescendantIds(categories, food)],
 *   text: "milk",
 * });
 * ```
 */
export function filterItems(
  items: readonly Item[],
  filter: ItemFilter,
): Item[] {
  const statuses =
    filter.status === undefined
      ? undefined
      : typeof filter.status === "string"
        ? [filter.status]
        : filter.status;
  const terms = filter.text === undefined ? [] : toTerms(filter.text);
  const { categoryIds, locationIds, tagIds, anyTagIds } = filter;

  return items.filter((item) => {
    if (
      statuses !== undefined &&
      statuses.length > 0 &&
      !statuses.includes(item.status)
    ) {
      return false;
    }
    if (
      categoryIds !== undefined &&
      categoryIds.length > 0 &&
      (item.categoryId === undefined || !categoryIds.includes(item.categoryId))
    ) {
      return false;
    }
    if (
      locationIds !== undefined &&
      locationIds.length > 0 &&
      (item.locationId === undefined || !locationIds.includes(item.locationId))
    ) {
      return false;
    }
    if (
      tagIds !== undefined &&
      tagIds.length > 0 &&
      !tagIds.every((t) => item.tagIds.includes(t))
    ) {
      return false;
    }
    if (
      anyTagIds !== undefined &&
      anyTagIds.length > 0 &&
      !anyTagIds.some((t) => item.tagIds.includes(t))
    ) {
      return false;
    }
    if (filter.minQuantity !== undefined && item.quantity < filter.minQuantity)
      return false;
    if (filter.maxQuantity !== undefined && item.quantity > filter.maxQuantity)
      return false;
    if (
      filter.hasExpiry !== undefined &&
      (item.expiresAt !== undefined) !== filter.hasExpiry
    ) {
      return false;
    }
    return matchesTerms(item, terms);
  });
}

/**
 * Free-text search over items (AND of whitespace-separated terms, case- and width-insensitive substring match).
 *
 * @remarks
 * The query is NFKC-normalized, lower-cased and split on whitespace (including the full-width space
 * U+3000, which NFKC turns into a normal space). Every term must be a substring of the item's name,
 * description, notes, unit, purchase.store or a string attribute value (numbers and booleans are not
 * searched), normalized the same way. A term never matches across two fields. Category, location and tag
 * names are not searched (items only hold their ids). No ranking: original order is kept.
 *
 * An empty or blank query returns all items. Statuses are not filtered. Returns a new array; `items` is
 * not mutated. To combine with structured criteria use {@link filterItems} with `text`.
 *
 * @param items - Items to search.
 * @param query - User input, e.g. `"ＵＳＢ ケーブル"` (matches "usb" and "ケーブル").
 * @returns Matching items in input order.
 *
 * @example
 * ```ts
 * const hits = searchItems(items, "usb cable");
 * ```
 */
export function searchItems(items: readonly Item[], query: string): Item[] {
  const terms = toTerms(query);
  return items.filter((item) => matchesTerms(item, terms));
}

/** Item field used by {@link sortItems}. */
export type ItemSortKey =
  | "name"
  | "quantity"
  | "createdAt"
  | "updatedAt"
  | "expiresAt";
/** Sort direction for {@link sortItems}. Default `"asc"`. */
export type SortOrder = "asc" | "desc";

function compareIds(a: Item, b: Item): number {
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

function compareStrings(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * Returns a new array of `items` sorted by `key`; `items` is not mutated.
 *
 * @remarks
 * - `"name"` uses `localeCompare(b, "ja", { numeric: true, sensitivity: "base" })` ("item 2" before "item 10").
 * - `createdAt`, `updatedAt` and `expiresAt` compare as strings (their fixed formats make that chronological).
 * - Items without `expiresAt` always sort LAST, for both orders.
 * - Ties are broken by id ascending (plain string comparison) for BOTH orders: `order` reverses only
 *   the key comparison, not the tie-break. The result is deterministic.
 *
 * @param items - Items to sort.
 * @param key - Field to sort by.
 * @param order - `"asc"` (default) or `"desc"`.
 * @returns A new sorted array.
 *
 * @example
 * ```ts
 * const soonestFirst = sortItems(items, "expiresAt");
 * const newestFirst = sortItems(items, "createdAt", "desc");
 * ```
 */
export function sortItems(
  items: readonly Item[],
  key: ItemSortKey,
  order: SortOrder = "asc",
): Item[] {
  const sign = order === "desc" ? -1 : 1;
  const compareKey = (a: Item, b: Item): number => {
    switch (key) {
      case "name":
        return a.name.localeCompare(b.name, "ja", {
          numeric: true,
          sensitivity: "base",
        });
      case "quantity":
        return a.quantity - b.quantity;
      case "createdAt":
        return compareStrings(a.createdAt, b.createdAt);
      case "updatedAt":
        return compareStrings(a.updatedAt, b.updatedAt);
      case "expiresAt": {
        // Absence is handled by the caller.
        return compareStrings(a.expiresAt ?? "", b.expiresAt ?? "");
      }
    }
  };
  return [...items].sort((a, b) => {
    if (key === "expiresAt") {
      const aMissing = a.expiresAt === undefined;
      const bMissing = b.expiresAt === undefined;
      if (aMissing !== bMissing) return aMissing ? 1 : -1;
      if (aMissing && bMissing) return compareIds(a, b);
    }
    const c = compareKey(a, b);
    return c !== 0 ? sign * c : compareIds(a, b);
  });
}

/**
 * Groups items by the key returned from `keyOf`.
 *
 * @remarks
 * Keys are compared with Map semantics (SameValueZero), so return primitives (strings, `null`), not
 * freshly built objects. Map keys keep the order of first occurrence; each group keeps input order.
 * Only keys that occur are present. `items` is not mutated.
 * Prefer {@link groupByCategory}, {@link groupByLocation} or {@link groupByStatus} for those fields.
 *
 * @param items - Items to group.
 * @param keyOf - Returns the group key of an item.
 * @returns A new `Map` from key to items.
 *
 * @example
 * ```ts
 * const byUnit = groupBy(items, (item) => item.unit ?? null);
 * ```
 */
export function groupBy<K>(
  items: readonly Item[],
  keyOf: (item: Item) => K,
): Map<K, Item[]> {
  const groups = new Map<K, Item[]>();
  for (const item of items) {
    const key = keyOf(item);
    const group = groups.get(key);
    if (group === undefined) groups.set(key, [item]);
    else group.push(item);
  }
  return groups;
}

/**
 * Groups items by `categoryId`; the `null` key holds items without a category.
 *
 * @remarks
 * Exact category only (no roll-up into parent categories). Only categories that occur are present.
 * Combine with {@link buildTree} to show counts per tree node.
 *
 * @param items - Items to group.
 * @returns A new `Map`, keys in order of first occurrence.
 */
export function groupByCategory(
  items: readonly Item[],
): Map<CategoryId | null, Item[]> {
  return groupBy(items, (item) => item.categoryId ?? null);
}

/**
 * Groups items by `locationId`; the `null` key holds items without a location.
 *
 * @remarks
 * Exact location only (no roll-up into parent locations). Only locations that occur are present.
 *
 * @param items - Items to group.
 * @returns A new `Map`, keys in order of first occurrence.
 */
export function groupByLocation(
  items: readonly Item[],
): Map<LocationId | null, Item[]> {
  return groupBy(items, (item) => item.locationId ?? null);
}

/**
 * Groups items by status into a record that always has every status key.
 *
 * @remarks
 * Keys are in `ITEM_STATUSES` order; a status no item has maps to `[]`, so indexing never yields
 * `undefined`. Each group keeps input order.
 *
 * @param items - Items to group.
 * @returns A new record from status to items.
 *
 * @example
 * ```ts
 * const counts = Object.entries(groupByStatus(items)).map(([status, list]) => [status, list.length]);
 * ```
 */
export function groupByStatus(
  items: readonly Item[],
): Record<ItemStatus, Item[]> {
  const result = Object.fromEntries(
    ITEM_STATUSES.map((s) => [s, [] as Item[]]),
  ) as Record<ItemStatus, Item[]>;
  for (const item of items) result[item.status].push(item);
  return result;
}

/** UTC calendar date (YYYY-MM-DD) of a Timestamp. Relies on the fixed toISOString() format. */
function utcDateOf(now: Timestamp): string {
  return now.slice(0, 10);
}

/**
 * Items that expire on or before (UTC date of `now` + `days`), INCLUDING already expired ones.
 *
 * @remarks
 * Use `expiringWithin` for an "expiring soon" list that should also show what is already past;
 * use {@link expired} for only the past ones. To get "soon but not yet expired", subtract `expired(...)`.
 *
 * Rules: `expiresAt ≤ limit` where `limit` is a `YYYY-MM-DD` date. Items without `expiresAt` and items with
 * status `"disposed"` or `"lost"` are excluded (`"active"`, `"lent"`, `"archived"` are included).
 * `days` is added as whole days in UTC (fractions are floored; negative values move the limit into the
 * past). A non-finite `days` returns `[]`. Dates are UTC: near midnight the local calendar day may differ.
 *
 * Sorted by `expiresAt` ascending (stable: equal dates keep input order). `items` is not mutated.
 *
 * @param items - Items to check.
 * @param days - Look-ahead in days; `0` means "today or earlier".
 * @param now - Current timestamp (e.g. `ctx.clock.now()`).
 * @returns Matching items, soonest first.
 *
 * @example
 * ```ts
 * const soon = expiringWithin(items, 7, defaultContext.clock.now());
 * ```
 */
export function expiringWithin(
  items: readonly Item[],
  days: number,
  now: Timestamp,
): Item[] {
  if (!Number.isFinite(days)) return [];
  const base = Date.parse(`${utcDateOf(now)}T00:00:00.000Z`);
  const limitMs = base + Math.floor(days) * DAY_MS;
  if (!Number.isFinite(limitMs)) return [];
  const limit = new Date(limitMs).toISOString().slice(0, 10);
  return items
    .filter(
      (item) =>
        item.expiresAt !== undefined &&
        item.expiresAt <= limit &&
        !EXCLUDED_FROM_EXPIRY.has(item.status),
    )
    .sort((a, b) => compareStrings(a.expiresAt ?? "", b.expiresAt ?? ""));
}

/**
 * Items whose `expiresAt` date is strictly before the UTC date of `now`.
 *
 * @remarks
 * An item expiring today is not expired yet (it is included by `expiringWithin(items, 0, now)`).
 * Items without `expiresAt` and items with status `"disposed"` or `"lost"` are excluded.
 * Original order is kept (unlike {@link expiringWithin}, not sorted). `items` is not mutated.
 *
 * @param items - Items to check.
 * @param now - Current timestamp (e.g. `ctx.clock.now()`).
 * @returns Expired items in input order.
 * @see {@link expiringWithin}
 *
 * @example
 * ```ts
 * const past = expired(items, "2026-01-01T09:00:00.000Z"); // expiresAt ≤ "2025-12-31"
 * ```
 */
export function expired(items: readonly Item[], now: Timestamp): Item[] {
  const today = utcDateOf(now);
  return items.filter(
    (item) =>
      item.expiresAt !== undefined &&
      item.expiresAt < today &&
      !EXCLUDED_FROM_EXPIRY.has(item.status),
  );
}

/**
 * Active items that need restocking: `quantity ≤ (item.minQuantity ?? defaultThreshold)`.
 *
 * @remarks
 * The comparison is inclusive (quantity equal to the threshold counts as low). An item's own
 * `minQuantity` (even `0`) takes precedence over `defaultThreshold`. Items with neither threshold are
 * excluded, so without `defaultThreshold` only items that set `minQuantity` can appear. Only status
 * `"active"` is considered. Original order is kept. `items` is not mutated.
 *
 * @param items - Items to check.
 * @param defaultThreshold - Threshold for items without `minQuantity`; omit to check only those that have one.
 * @returns Low-stock items in input order.
 *
 * @example
 * ```ts
 * const toBuy = lowStock(items, 1); // quantity ≤ 1 unless the item sets minQuantity
 * ```
 */
export function lowStock(
  items: readonly Item[],
  defaultThreshold?: number,
): Item[] {
  return items.filter((item) => {
    if (item.status !== "active") return false;
    const threshold = item.minQuantity ?? defaultThreshold;
    return threshold !== undefined && item.quantity <= threshold;
  });
}

/**
 * Sum of `quantity` over all items. `0` for an empty list.
 *
 * @remarks
 * Units and statuses are ignored, so filter first (e.g. {@link filterItems} by status) and only sum items
 * that share a unit. Plain floating-point addition.
 *
 * @param items - Items to sum.
 * @returns The total quantity.
 */
export function totalQuantity(items: readonly Item[]): number {
  let total = 0;
  for (const item of items) total += item.quantity;
  return total;
}

/**
 * Open loans: those without `returnedAt` (the item has not been returned yet).
 *
 * @remarks
 * Use it to find the loan to pass to {@link returnItem}. Original order is kept; `loans` is not mutated.
 *
 * @param loans - Loans to check (e.g. `await store.loans.list()`).
 * @returns Open loans in input order.
 *
 * @example
 * ```ts
 * const [open] = activeLoans(await store.loans.list((l) => l.itemId === item.id));
 * ```
 */
export function activeLoans(loans: readonly Loan[]): Loan[] {
  return loans.filter((loan) => loan.returnedAt === undefined);
}

/**
 * Open loans whose `dueAt` is strictly before `now`.
 *
 * @remarks
 * `dueAt === now` is not overdue. A loan without `dueAt` is never overdue; returned loans are never
 * overdue. Timestamps compare as strings, so `now` must be in `Date.prototype.toISOString()` format.
 * Original order is kept; `loans` is not mutated.
 *
 * @param loans - Loans to check.
 * @param now - Current timestamp (e.g. `ctx.clock.now()`).
 * @returns Overdue loans in input order.
 *
 * @example
 * ```ts
 * const late = overdueLoans(await store.loans.list(), new Date().toISOString());
 * ```
 */
export function overdueLoans(loans: readonly Loan[], now: Timestamp): Loan[] {
  return loans.filter(
    (loan) =>
      loan.returnedAt === undefined &&
      loan.dueAt !== undefined &&
      loan.dueAt < now,
  );
}
