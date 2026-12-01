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
 * Async persistence port for one entity type, keyed by its branded ID.
 *
 * Implementations may be backed by anything (memory, IndexedDB, a server).
 * Core logic stays pure and only talks to storage through this interface.
 */
export interface Repository<T extends { readonly id: Id }, Id extends string> {
  /** Returns the entity with `id`, or `undefined` when absent. */
  get(id: Id): Promise<T | undefined>;
  /**
   * Returns all entities (optionally only those matching `predicate`) in
   * insertion order, i.e. the order of the first save of each id.
   */
  list(predicate?: (entity: T) => boolean): Promise<T[]>;
  /** Upsert. Overwriting an existing id keeps its original position. */
  save(entity: T): Promise<void>;
  /** Removes the entity. Resolves `true` if something was removed. */
  delete(id: Id): Promise<boolean>;
}

/**
 * Creates a repository backed by a `Map`.
 *
 * Entities are stored and returned as `structuredClone` copies, so callers
 * cannot mutate stored state through objects they passed in or got back.
 * The `predicate` given to `list` also receives a copy.
 *
 * `initial` entities are saved in iteration order with the same upsert
 * semantics as `save`: a duplicate id overwrites the earlier entry and keeps
 * its first position. A deleted id that is saved again goes to the end.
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
 * Looks up `id` and wraps the result. A miss returns
 * `NOT_FOUND` with `details: { entity: entityName, id }`.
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

/** One repository per entity type of the inventory domain. */
export interface InventoryStore {
  readonly items: Repository<Item, ItemId>;
  readonly categories: Repository<Category, CategoryId>;
  readonly locations: Repository<Location, LocationId>;
  readonly tags: Repository<Tag, TagId>;
  readonly loans: Repository<Loan, LoanId>;
  readonly movements: Repository<StockMovement, MovementId>;
}

/**
 * Creates an `InventoryStore` of independent in-memory repositories.
 * Each call returns a fresh store that shares no state with other stores.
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
 * Persists the result of a core/stock operation: saves the item, appends the
 * movement and saves the loan if present (in that order, sequentially).
 *
 * The parameter type is structurally compatible with stock's `StockChange`
 * and `LoanChange` without importing them. This is not transactional: if a
 * custom repository rejects midway, earlier writes are not rolled back.
 * Saving a movement whose id already exists overwrites it in place (upsert).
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
 * Movements of `itemId`, sorted by `at` ascending, ties broken by insertion
 * order. `at` uses the fixed `toISOString()` format, so string comparison is
 * chronological. `Array.prototype.sort` is stable, which preserves insertion
 * order for equal timestamps.
 */
export async function historyOf(
  store: InventoryStore,
  itemId: ItemId,
): Promise<StockMovement[]> {
  const movements = await store.movements.list((m) => m.itemId === itemId);
  return movements.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
}
