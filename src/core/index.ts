/**
 * Pure domain logic for an item (belongings) management app (`entities-models/core`). Types, schemas,
 * ids, `Result`, `OpContext` and entity factories come from the root entry point `entities-models`;
 * import from both (this entry point does not re-export models).
 *
 * @remarks
 * Modules:
 * - Stock operations: {@link consume}, {@link restock}, {@link adjustQuantity}, {@link setQuantity},
 *   {@link moveItem}, {@link changeStatus}, {@link disposeItem}, {@link lendItem}, {@link returnItem},
 *   {@link canTransition}. Each returns `Result<StockChange | LoanChange>`.
 * - Queries: {@link filterItems}, {@link searchItems}, {@link sortItems}, `groupBy*`, {@link expiringWithin},
 *   {@link expired}, {@link lowStock}, {@link totalQuantity}, {@link activeLoans}, {@link overdueLoans}.
 * - Trees (categories, locations): {@link buildTree}, {@link getDescendantIds}, {@link getPath},
 *   {@link wouldCreateCycle}, {@link reparent}.
 * - Persistence: {@link Repository}, {@link InventoryStore}, {@link createInMemoryStore},
 *   {@link getOrError}, {@link commitChange}, {@link historyOf}.
 * - Sending to an external API: {@link persist} (`Result` + injected `send` → `Promise<Result>`).
 *
 * Canonical flow for changing an item: load the item → call a stock operation → check `result.ok`
 * → persist with `commitChange(store, result.value)`. Create items with `createItem` from models and
 * save them with `store.items.save`; edit descriptive fields with models' `updateItem`. Change quantity,
 * status and location only through the stock operations, so a movement is recorded.
 *
 * Conventions:
 * - Pure functions: inputs are never mutated; new objects are returned. Nothing touches storage except
 *   the repository functions.
 * - Errors are values: functions return `Result<T, DomainError>` and never throw for domain errors.
 *   Switch on `result.error.code`. Repository functions are async and only reject if a repository does.
 * - Time and ids are injected through `OpContext` (`{ clock, ids }`): use `defaultContext` in apps and
 *   `fixedClock` + `sequentialIdGenerator` in tests. Operations call them only after all input checks
 *   pass (see each function).
 * - Ids are branded strings (`ItemId`, `CategoryId`, ...). Use entity ids or `as*Id(...)`, not raw literals.
 *
 * @example
 * ```ts
 * import { consume, commitChange, createInMemoryStore } from "entities-models/core";
 * import { createItem, defaultContext } from "../models/index.js";
 *
 * const store = createInMemoryStore();
 * const created = createItem({ name: "Milk", quantity: 2, unit: "pack" }, defaultContext);
 * if (!created.ok) throw new Error(created.error.message);
 * await store.items.save(created.value);
 *
 * const r = consume(created.value, { amount: 1 }, defaultContext);
 * if (r.ok) await commitChange(store, r.value);
 * else console.error(r.error.code, r.error.message);
 * ```
 *
 * @packageDocumentation
 */
export { type PersistOptions, persist, type Send } from "./persist.js";
export {
  activeLoans,
  expired,
  expiringWithin,
  filterItems,
  groupBy,
  groupByCategory,
  groupByLocation,
  groupByStatus,
  type ItemFilter,
  type ItemSortKey,
  lowStock,
  overdueLoans,
  type SortOrder,
  searchItems,
  sortItems,
  totalQuantity,
} from "./query.js";
export {
  commitChange,
  createInMemoryRepository,
  createInMemoryStore,
  getOrError,
  historyOf,
  type InventoryStore,
  type Repository,
} from "./repository.js";
export {
  ALLOWED_TRANSITIONS,
  adjustQuantity,
  canTransition,
  changeStatus,
  consume,
  disposeItem,
  type LoanChange,
  lendItem,
  moveItem,
  restock,
  returnItem,
  type StockChange,
  setQuantity,
} from "./stock.js";
export {
  buildTree,
  getDescendantIds,
  getPath,
  reparent,
  type TreeEntity,
  type TreeNode,
  wouldCreateCycle,
} from "./tree.js";
