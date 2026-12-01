import { domainError } from "./errors.js";
import { err, ok, type Result } from "./result.js";

/**
 * Async persistence port for one entity type, keyed by its branded id.
 *
 * @remarks
 * Implement it to back the store with IndexedDB, SQLite, a server, etc.; {@link createInMemoryRepository}
 * is the reference implementation. Load entities, call a pure function, then save the result.
 *
 * With Drizzle ORM, keep the app's table definitions and map between rows and domain entities in
 * the repository. Validate mapped rows with the domain's entity parser before returning them.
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
   * Filtering happens in memory.
   */
  list(predicate?: (entity: T) => boolean): Promise<T[]>;
  /** Upsert by `entity.id`. Overwriting an existing id keeps its original position. */
  save(entity: T): Promise<void>;
  /**
   * Removes the entity. Resolves `true` if something was removed, `false` if it did not exist.
   * Hard delete with no cascade. Use a domain-specific archive operation to keep history.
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
 * the end.
 *
 * @param initial - Optional seed entities (not validated).
 * @returns A new, independent repository.
 *
 * @example
 * ```ts
 * const records = createInMemoryRepository<{ id: string; name: string }, string>();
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
 * Loads `id` from `repo` as a `Result`, returning `NOT_FOUND` for a missing entity.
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
 * const records = createInMemoryRepository([{ id: "record-1", name: "Example" }]);
 * const found = await getOrError(records, "record-1", "Record");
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

/** A repository with snapshot/restore hooks for in-memory transactions. */
export interface SnapshotRepository<
  T extends { readonly id: Id },
  Id extends string,
> extends Repository<T, Id> {
  snapshot(): () => void;
}

/**
 * Creates an isolated in-memory repository with snapshot/restore support.
 * A snapshot captures the entire repository; restoring also discards writes made after capture.
 * Values follow the same cloning and insertion-order rules as {@link createInMemoryRepository}.
 */
export function createSnapshotRepository<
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
