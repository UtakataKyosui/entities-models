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
} from "../models/index.js";
import { domainError, err, ok } from "../models/index.js";

/**
 * Async persistence port for one entity type, keyed by its branded id.
 *
 * @remarks
 * Implement it to back the store with IndexedDB, SQLite, a server, etc.; {@link createInMemoryRepository}
 * is the reference implementation. Core operations never call a repository themselves: load entities,
 * call a pure function, then save the result (see {@link commitChange}).
 *
 * With Drizzle ORM, keep the app's table definitions and map between rows and domain entities in
 * the repository. Validate mapped rows with the corresponding entity parser from
 * `@utakatakyosui/btsu/models` before returning them.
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
  const {
    get,
    list,
    save,
    delete: remove,
  } = createSnapshotRepository<T, Id>(initial);
  return { get, list, save, delete: remove };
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
  /** Items (@utakatakyosui/btsu). Write quantity/status/location changes through stock operations + {@link commitChange}. */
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
  /**
   * Optional transaction boundary. When present, {@link commitChange} runs all of its writes inside it.
   *
   * @remarks
   * Run `fn` with a transaction-scoped store `tx` and resolve with its result once the transaction has
   * committed. If `fn` rejects, roll back every write made through `tx` and reject with the same error.
   * `tx` may be this store itself when the backend tracks the transaction implicitly; otherwise return a
   * store whose repositories route their reads and writes into the transaction. Whether `tx` exposes a
   * `transaction` of its own (nesting) is up to the implementation; core never nests.
   *
   * {@link createInMemoryStore} implements it with a snapshot and restore.
   * With a callback-based Drizzle transaction, build the callback's store from the transaction
   * client so each repository uses the same transaction.
   *
   * @param fn - Work to run in the transaction. Use only `tx` inside it, not the outer store.
   * @returns The value `fn` resolved with.
   *
   * @example
   * ```ts
   * // Sketch for a SQL client with a callback-style transaction API.
   * const store: InventoryStore = {
   *   ...storeFor(db),
   *   transaction: (fn) => db.transaction((trx) => fn(storeFor(trx))),
   * };
   * ```
   */
  transaction?<T>(fn: (tx: InventoryStore) => Promise<T>): Promise<T>;
}

/** Internal: a {@link Repository} plus snapshot/restore hooks used by the in-memory transaction. */
interface SnapshotRepository<T extends { readonly id: Id }, Id extends string>
  extends Repository<T, Id> {
  snapshot(): () => void;
}

function createSnapshotRepository<
  T extends { readonly id: Id },
  Id extends string,
>(initial?: Iterable<T>): SnapshotRepository<T, Id> {
  let map = new Map<Id, T>();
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
    snapshot() {
      // Stored values are private clones that are replaced, never mutated, so a shallow copy suffices.
      const saved = new Map(map);
      return () => {
        map = saved;
      };
    },
  };
}

/**
 * Creates an {@link InventoryStore} of independent in-memory repositories (see {@link createInMemoryRepository}).
 *
 * @remarks
 * Each call returns a fresh store that shares no state with other stores. Seed data is not validated.
 *
 * The store has a {@link InventoryStore.transaction | transaction}: it snapshots all six repositories,
 * runs `fn` with the store it was called on as `tx`, and restores the snapshot if `fn` rejects. The
 * snapshot is whole-store and not isolated: writes made through the store by other code while `fn` is
 * pending are also discarded on rollback, and are visible inside `fn`. Nested calls each take their own
 * snapshot. If you spread the store and replace a repository (`{ ...store, movements: custom }`), writes
 * go to the replacement, but only the six built-in repositories are rolled back.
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
  const repos = [
    createSnapshotRepository<Item, ItemId>(seed?.items),
    createSnapshotRepository<Category, CategoryId>(seed?.categories),
    createSnapshotRepository<Location, LocationId>(seed?.locations),
    createSnapshotRepository<Tag, TagId>(seed?.tags),
    createSnapshotRepository<Loan, LoanId>(seed?.loans),
    createSnapshotRepository<StockMovement, MovementId>(seed?.movements),
  ] as const;
  const [items, categories, locations, tags, loans, movements] = repos;
  const expose = <T extends { readonly id: Id }, Id extends string>(
    r: Repository<T, Id>,
  ): Repository<T, Id> => ({
    get: r.get,
    list: r.list,
    save: r.save,
    delete: r.delete,
  });
  const store: InventoryStore = {
    items: expose(items),
    categories: expose(categories),
    locations: expose(locations),
    tags: expose(tags),
    loans: expose(loans),
    movements: expose(movements),
    async transaction(fn) {
      // `this` is the object it was called on, so a spread copy with replaced repositories
      // (`{ ...store, movements: custom }`) still writes to those replacements.
      const tx: InventoryStore = this ?? store;
      const restores = repos.map((r) => r.snapshot());
      try {
        return await fn(tx);
      } catch (error) {
        for (const restore of restores) {
          restore();
        }
        throw error;
      }
    },
  };
  return store;
}

/**
 * Persists the successful result of a stock operation: saves the item, the movement and the loan if present.
 *
 * @remarks
 * Pass `result.value` of any stock operation ({@link StockChange} or {@link LoanChange}) after checking
 * `result.ok`. Writes run sequentially in this order: `store.items.save(item)`,
 * `store.movements.save(movement)`, then `store.loans.save(loan)` when `loan` is present.
 *
 * When `store.transaction` is defined, the writes run inside `store.transaction((tx) => ...)` against
 * `tx`, so a rejection midway rolls back the earlier writes (the in-memory store does this). Without it,
 * the writes go straight to `store` and are not rolled back: if a repository rejects midway, the promise
 * rejects with that error and earlier writes remain. Either way the promise rejects with the repository's
 * error. Saving a movement whose id already exists overwrites it in place (upsert), so retrying the same
 * change is safe. With the in-memory repositories the writes never reject.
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
  if (store.transaction !== undefined) {
    await store.transaction((tx) => writeChange(tx, change));
    return;
  }
  await writeChange(store, change);
}

async function writeChange(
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
