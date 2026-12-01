import type {
  Category,
  CategoryId,
  Item,
  ItemId,
  Loan,
  LoanId,
  Location,
  LocationId,
  MovementId,
  Result,
  StockMovement,
  Tag,
  TagId,
} from "@entities-models/models";
import { domainError, err, ok } from "@entities-models/models";

/**
 * Async persistence port for one entity type, keyed by its branded id.
 *
 * @remarks
 * Implement it to back the store with IndexedDB, SQLite, a server, etc.; {@link createInMemoryRepository}
 * is the reference implementation. Core operations never call a repository themselves: load entities,
 * call a pure function, then save the result (see {@link commitChange}).
 *
 * Contract expected by core and by the in-memory implementation: `save` is an upsert, `list` returns
 * insertion order, and a missing entity is `undefined` / `false`, not a rejection. Repositories do not
 * validate entities; validate untrusted data with the models `parse*` functions first.
 */
export interface Repository<T extends { readonly id: Id }, Id extends string> {
  /**
   * Returns the entity with `id`, or `undefined` when absent.
   * Use {@link getOrError} to get a `Result` with `NOT_FOUND` instead.
   */
  get(id: Id): Promise<T | undefined>;
  /**
   * Returns all entities (optionally only those matching `predicate`) in
   * insertion order, i.e. the order of the first save of each id.
   * Filtering happens in memory; use the query functions (e.g. {@link filterItems}) on the result.
   */
  list(predicate?: (entity: T) => boolean): Promise<T[]>;
  /** Upsert by `entity.id`. Overwriting an existing id keeps its original position. */
  save(entity: T): Promise<void>;
  /**
   * Removes the entity. Resolves `true` if something was removed, `false` if it did not exist.
   * Hard delete with no cascade: prefer {@link disposeItem} / `"archived"` for items to keep history.
   */
  delete(id: Id): Promise<boolean>;
}

/**
 * Creates a {@link Repository} backed by a `Map` (no persistence; for tests, prototypes and demos).
 *
 * @remarks
 * Entities are stored and returned as `structuredClone` copies, so callers cannot mutate stored state
 * through objects they passed in or got back. The `predicate` given to `list` also receives a copy.
 * Methods never reject.
 *
 * `initial` entities are saved in iteration order with the same upsert semantics as `save`: a duplicate
 * id overwrites the earlier entry and keeps its first position. A deleted id that is saved again goes to
 * the end. Usually you want {@link createInMemoryStore} instead.
 *
 * @param initial - Optional seed entities (not validated).
 * @returns A new, independent repository.
 *
 * @example
 * ```ts
 * const tags = createInMemoryRepository<Tag, TagId>();
 * ```
 */
export function createInMemoryRepository<
  T extends { readonly id: Id },
  Id extends string,
>(initial?: Iterable<T>): Repository<T, Id> {
  const map = new Map<Id, T>();
  if (initial) {
    for (const entity of initial) {
      map.set(entity.id, structuredClone(entity));
    }
  }
  return {
    async get(id) {
      const found = map.get(id);
      return found === undefined ? undefined : structuredClone(found);
    },
    async list(predicate) {
      const out: T[] = [];
      for (const stored of map.values()) {
        const copy = structuredClone(stored);
        if (predicate === undefined || predicate(copy)) {
          out.push(copy);
        }
      }
      return out;
    },
    async save(entity) {
      map.set(entity.id, structuredClone(entity));
    },
    async delete(id) {
      return map.delete(id);
    },
  };
}

/**
 * Loads `id` from `repo` as a `Result`, so a missing entity fits the same error flow as stock operations.
 *
 * @remarks
 * A miss resolves to `err` with code `NOT_FOUND`, message `` `${entityName} not found: ${id}` `` and
 * `details: { entity: entityName, id }`. It never rejects unless `repo.get` rejects.
 *
 * @param repo - Repository to read, e.g. `store.items`.
 * @param id - Branded id.
 * @param entityName - Label used in the error, e.g. `"Item"`.
 * @returns `ok(entity)` or `err(NOT_FOUND)`.
 *
 * @example
 * ```ts
 * const found = await getOrError(store.items, asItemId("item-1"), "Item");
 * if (!found.ok) return found;
 * const r = consume(found.value, { amount: 1 }, defaultContext);
 * ```
 */
export async function getOrError<
  T extends { readonly id: Id },
  Id extends string,
>(repo: Repository<T, Id>, id: Id, entityName: string): Promise<Result<T>> {
  const found = await repo.get(id);
  if (found === undefined) {
    return err(
      domainError("NOT_FOUND", `${entityName} not found: ${id}`, {
        entity: entityName,
        id,
      }),
    );
  }
  return ok(found);
}

/**
 * One {@link Repository} per entity type of the inventory domain.
 *
 * @remarks
 * Pass it to {@link commitChange} and {@link historyOf}. Create one with {@link createInMemoryStore}, or
 * build your own object with custom repositories. References between entities (e.g. `item.categoryId`)
 * are not enforced by the store.
 */
export interface InventoryStore {
  /** Items (belongings). Write quantity/status/location changes through stock operations + {@link commitChange}. */
  readonly items: Repository<Item, ItemId>;
  /** Category tree nodes; see {@link buildTree} and {@link reparent}. */
  readonly categories: Repository<Category, CategoryId>;
  /** Location tree nodes; see {@link buildTree} and {@link reparent}. */
  readonly locations: Repository<Location, LocationId>;
  /** Tags referenced by `item.tagIds`. */
  readonly tags: Repository<Tag, TagId>;
  /** Loans created by {@link lendItem} and closed by {@link returnItem}. */
  readonly loans: Repository<Loan, LoanId>;
  /** Append-only history events; read per item with {@link historyOf}. */
  readonly movements: Repository<StockMovement, MovementId>;
}

/**
 * Creates an {@link InventoryStore} of independent in-memory repositories (see {@link createInMemoryRepository}).
 *
 * @remarks
 * Each call returns a fresh store that shares no state with other stores. Seed data is not validated.
 *
 * @param seed - Optional initial entities per repository.
 * @returns A new in-memory store.
 *
 * @example
 * ```ts
 * const store = createInMemoryStore({ items: [item] });
 * ```
 */
export function createInMemoryStore(seed?: {
  items?: Iterable<Item>;
  categories?: Iterable<Category>;
  locations?: Iterable<Location>;
  tags?: Iterable<Tag>;
  loans?: Iterable<Loan>;
  movements?: Iterable<StockMovement>;
}): InventoryStore {
  return {
    items: createInMemoryRepository<Item, ItemId>(seed?.items),
    categories: createInMemoryRepository<Category, CategoryId>(
      seed?.categories,
    ),
    locations: createInMemoryRepository<Location, LocationId>(seed?.locations),
    tags: createInMemoryRepository<Tag, TagId>(seed?.tags),
    loans: createInMemoryRepository<Loan, LoanId>(seed?.loans),
    movements: createInMemoryRepository<StockMovement, MovementId>(
      seed?.movements,
    ),
  };
}

/**
 * Persists the successful result of a stock operation: saves the item, the movement and the loan if present.
 *
 * @remarks
 * Pass `result.value` of any stock operation ({@link StockChange} or {@link LoanChange}) after checking
 * `result.ok`. Writes run sequentially in this order: `store.items.save(item)`,
 * `store.movements.save(movement)`, then `store.loans.save(loan)` when `loan` is present.
 *
 * Not transactional: if a custom repository rejects midway, the promise rejects with that error and earlier
 * writes are not rolled back. Wrap it in your storage's transaction if you need atomicity. Saving a
 * movement whose id already exists overwrites it in place (upsert), so retrying the same change is safe.
 * With the in-memory store it never rejects.
 *
 * @param store - Target store.
 * @param change - The `value` of an `ok` result from a stock operation.
 * @returns Resolves when all writes are done.
 *
 * @example
 * ```ts
 * const r = consume(item, { amount: 1 }, defaultContext);
 * if (r.ok) await commitChange(store, r.value);
 * ```
 */
export async function commitChange(
  store: InventoryStore,
  change: {
    readonly item: Item;
    readonly movement: StockMovement;
    readonly loan?: Loan;
  },
): Promise<void> {
  await store.items.save(change.item);
  await store.movements.save(change.movement);
  if (change.loan !== undefined) {
    await store.loans.save(change.loan);
  }
}

/**
 * The history of one item: its movements, oldest first.
 *
 * @remarks
 * Sorted by `at` ascending (string comparison of `toISOString()` timestamps, which is chronological);
 * equal timestamps keep insertion order. Reads all movements via `store.movements.list` and filters in
 * memory. Returns `[]` for an unknown item. Rejects only if the repository rejects.
 *
 * @param store - Store to read.
 * @param itemId - Branded item id.
 * @returns The item's movements, oldest first. Reverse it for newest first.
 *
 * @example
 * ```ts
 * const history = await historyOf(store, item.id);
 * const consumed = history.filter((m) => m.type === "quantity_changed" && m.cause === "consume");
 * ```
 */
export async function historyOf(
  store: InventoryStore,
  itemId: ItemId,
): Promise<StockMovement[]> {
  const movements = await store.movements.list((m) => m.itemId === itemId);
  return movements.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
}
