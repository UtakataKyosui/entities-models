import {
  createSnapshotRepository,
  type Repository,
} from "@utakatakyosui/utils-core";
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
  StockMovement,
  Tag,
  TagId,
} from "../models/index.js";

export {
  createInMemoryRepository,
  getOrError,
  type Repository,
} from "@utakatakyosui/utils-core";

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
