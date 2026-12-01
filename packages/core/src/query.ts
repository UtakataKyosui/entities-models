import {
  type CategoryId,
  ITEM_STATUSES,
  type Item,
  type ItemStatus,
  type Loan,
  type LocationId,
  type TagId,
  type Timestamp,
} from "@entities-models/models";

/**
 * Criteria for {@link filterItems}. All present criteria are combined with AND.
 * Absent criteria and empty arrays are ignored.
 */
export type ItemFilter = {
  /** A single status or a list; the item's status must be one of them. */
  readonly status?: ItemStatus | readonly ItemStatus[];
  /**
   * `item.categoryId` must be in the list (exact membership; an item without a category never matches).
   * To include subcategories, expand the list first with `getDescendantIds` from tree.
   */
  readonly categoryIds?: readonly CategoryId[];
  /** `item.locationId` must be in the list (exact membership; an item without a location never matches). */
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
 * Returns the items that match every present criterion of `filter`, in their original order.
 * Absent criteria and empty arrays are ignored. `items` is not mutated.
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
 * Full-text search. The query is NFKC-normalized, lower-cased and split on whitespace
 * (including the full-width space U+3000, which NFKC turns into a normal space).
 * Every term must be a substring of the item's name, description, notes, unit, purchase.store
 * or a string attribute value (numbers and booleans are not searched), normalized the same way.
 * An empty or blank query returns all items. Original order is kept. `items` is not mutated.
 */
export function searchItems(items: readonly Item[], query: string): Item[] {
  const terms = toTerms(query);
  return items.filter((item) => matchesTerms(item, terms));
}

export type ItemSortKey =
  | "name"
  | "quantity"
  | "createdAt"
  | "updatedAt"
  | "expiresAt";
export type SortOrder = "asc" | "desc";

function compareIds(a: Item, b: Item): number {
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

function compareStrings(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * Returns a new sorted array; `items` is not mutated. The sort is stable.
 * "name" uses `localeCompare(b, "ja", { numeric: true, sensitivity: "base" })`; timestamps and
 * `expiresAt` compare as strings (their fixed formats make that chronological).
 * Items without `expiresAt` always sort LAST, for both orders.
 * Ties are broken by id ascending (plain string comparison) for BOTH orders: `order` reverses
 * only the key comparison, not the tie-break.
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
 * Groups items by `keyOf`. Keys are compared with Map semantics (SameValueZero).
 * Map keys and each group keep the insertion order of first occurrence.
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

/** Groups by `categoryId`; `null` = no category. */
export function groupByCategory(
  items: readonly Item[],
): Map<CategoryId | null, Item[]> {
  return groupBy(items, (item) => item.categoryId ?? null);
}

/** Groups by `locationId`; `null` = no location. */
export function groupByLocation(
  items: readonly Item[],
): Map<LocationId | null, Item[]> {
  return groupBy(items, (item) => item.locationId ?? null);
}

/** Every status key is present (empty array when no item has it), in `ITEM_STATUSES` order. */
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
 * Items with `expiresAt` ≤ (UTC date of `now` + `days`), including already expired ones,
 * whose status is not "disposed" or "lost". Items without `expiresAt` are excluded.
 * Sorted by `expiresAt` ascending (stable: equal dates keep their original order).
 * `days` is added as whole days in UTC (a fractional part is effectively truncated toward the
 * earlier date; negative values move the limit into the past). A non-finite `days` returns [].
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
 * Items with `expiresAt` < UTC date of `now` (an item expiring today is not expired yet),
 * excluding status "disposed" and "lost". Original order is kept.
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
 * Active items with `quantity` ≤ (`item.minQuantity` ?? `defaultThreshold`).
 * An item's own `minQuantity` (even 0) takes precedence. Items with no threshold are excluded.
 * Original order is kept.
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

/** Sum of `quantity` over all items, regardless of unit or status. 0 for an empty list. */
export function totalQuantity(items: readonly Item[]): number {
  let total = 0;
  for (const item of items) total += item.quantity;
  return total;
}

/** Loans without `returnedAt`. Original order is kept. */
export function activeLoans(loans: readonly Loan[]): Loan[] {
  return loans.filter((loan) => loan.returnedAt === undefined);
}

/**
 * Active loans with `dueAt` < `now` (strictly; `dueAt === now` is not overdue).
 * A loan without `dueAt` is never overdue. Original order is kept.
 */
export function overdueLoans(loans: readonly Loan[], now: Timestamp): Loan[] {
  return loans.filter(
    (loan) =>
      loan.returnedAt === undefined &&
      loan.dueAt !== undefined &&
      loan.dueAt < now,
  );
}
