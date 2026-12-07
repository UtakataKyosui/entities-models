# 設計と API の契約

ワークスペース全体の設計原則と、btsu のモデル・コア API の契約をまとめます。共通 API の実装は utils-core にあります。各パッケージの利用方法は [ルートの README](../README.md#パッケージを選ぶ)、開発・検証手順は [CONTRIBUTING.md](../CONTRIBUTING.md) を参照してください。初期のタスク分割は [実装計画（履歴）](plan.md) に残しています。

## パッケージの責務

| パッケージ     | 責務                                                                                        |
| -------------- | ------------------------------------------------------------------------------------------- |
| `utils-core`   | Result・エラー・検証・共通スキーマ・時刻・ID・永続化・汎用リポジトリ                        |
| `btsu`         | 持ち物とタグのモデル、在庫・貸出操作、検索・ツリー、InventoryStore                          |
| `huku`         | 服のモデル、作成・編集・絞り込み、手放した記録、ブランド・カテゴリの選択候補                |
| `kurashi`      | 定期タスクのモデル、Temporal による繰り返し計算、状態と履歴、期間内の予定の一覧             |
| `shishutsu`    | 支出予定と資産のモデル、decimal.js による 10 進数金額の計算、購入状態と合計、購入時期の目安 |
| `utils-effect` | 共通 Result と Effect v4 の相互変換、Effect による永続化                                    |

ドメインパッケージと Effect アダプターは `utils-core` に依存します。Effect の依存はアダプター内に閉じ、純粋なモデルパッケージには持ち込みません。

## 0. Workspace rules

- The pnpm workspace publishes ESM packages built with Rslib. `packages/btsu`, `packages/huku`, `packages/kurashi` and `packages/shishutsu` expose domain models and core logic. `packages/utils-effect` publishes the shared Effect adapters as `@utakatakyosui/utils-effect`.
- Shared results, errors, schemas, validation, contexts, persistence and generic repositories live in `packages/utils-core`. All domain packages and the Effect adapter depend on `@utakatakyosui/utils-core`; only the adapter requires `effect` as a peer dependency. Other domain packages have no runtime dependency on `btsu`. Existing shared exports from `btsu/models` and `btsu/core` remain compatible re-exports. Inventory stores and stock operations stay in `btsu`.
- Relative imports use the `.js` extension (`import { x } from "./result.js"`), as NodeNext resolution requires.
- Test files sit next to the source (`foo.ts` → `foo.test.ts`) and use vitest (`import { describe, expect, it } from "vitest"`). Tests import the module under test directly (`./stock.js`), never through `index.ts`.
- `tsconfig.base.json` sets `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes` and `verbatimModuleSyntax`. Use `import type` for type-only imports.
- Lint and format with Biome (`pnpm lint`, `pnpm format`): 2-space indent, double quotes.
- Purity: no I/O and no global mutable state. Never call `Date.now()`, `new Date()` without an argument, or `crypto.randomUUID()` inside logic. Time and IDs come from the injected `Clock` and `IdGenerator`. Only the default implementations in `packages/utils-core/src/deps.ts` may call them.

---

## 1. Conventions

| Concern               | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| IDs                   | Branded strings built with zod: `z.string().min(1).brand("ItemId")`. Type is `z.infer<typeof ItemIdSchema>`. One brand per entity: `ItemId`, `CategoryId`, `LocationId`, `TagId`, `LoanId`, `MovementId`.                                                                                                                                                                                                                                                                                                                                                                               |
| Branding a raw string | Unchecked cast helpers in models: `asItemId(s: string): ItemId`, and `asCategoryId`, `asLocationId`, `asTagId`, `asLoanId`, `asMovementId` in the same way. Core uses them on `ctx.ids.generate()`.                                                                                                                                                                                                                                                                                                                                                                                     |
| Timestamps            | `type Timestamp = string` (not branded). The format is **exactly** `Date.prototype.toISOString()`: UTC, `Z`, milliseconds, e.g. `2026-01-02T03:04:05.678Z`. Schema: `z.iso.datetime({ precision: 3 })`. Because of this fixed format, lexicographic comparison equals chronological comparison and may be used.                                                                                                                                                                                                                                                                         |
| Calendar dates        | `type IsoDate = string`, `YYYY-MM-DD`. Schema: `z.iso.date()`. Used for `expiresAt` and `purchase.date`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Money                 | `{ amount: number; currency: string }`. `amount` is an integer in **minor units** (JPY 1500 → `1500`, USD 12.34 → `1234`) and must be ≥ 0. `currency` is an ISO-4217 code matching `/^[A-Z]{3}$/`.                                                                                                                                                                                                                                                                                                                                                                                      |
| Decimal money         | `shishutsu` uses `DecimalMoney` (`{ amount: string; currency: string }`) instead of `Money`. `amount` is a canonical non-negative decimal string with at most 15 integer and 6 fractional digits (`"1500.50"` → `"1500.5"`). Arithmetic uses a module-local `decimal.js` clone; `Decimal` never appears in public types. Totals may exceed the digit limit. See [shishutsu](../packages/shishutsu/README.md).                                                                                                                                                                           |
| Quantity              | `number`, finite, ≥ 0. Decimals are allowed (e.g. 0.5 l). No rounding is done anywhere.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Optional fields       | Under `exactOptionalPropertyTypes`, "absent" means **the key is omitted**, never `undefined`. To clear a field, build a new object without the key (destructure it out). Never write `{ ...x, locationId: undefined }`. **Every optional schema field uses `.exactOptional()`, never `.optional()`.** In zod 4.6, `.optional()` infers `field?: T \| undefined`, which is not assignable to `field?: T` under exactOptionalPropertyTypes and would break `TreeEntity` and other structural types. `.exactOptional()` infers `field?: T` and rejects an explicit `undefined` at runtime. |
| Immutability          | Entities are plain JSON-serializable objects. Types are deep-readonly: use `.readonly()` on object schemas and `z.array(...).readonly()` for arrays. Functions never mutate their inputs. They return new objects.                                                                                                                                                                                                                                                                                                                                                                      |
| Types                 | Types are **inferred from schemas** (`z.infer`), which is the single source of truth. Do not hand-write duplicate interfaces.                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Strings               | Names are trimmed (`z.string().trim().min(1).max(200)`). Free text (`description`, `notes`, `reason`) uses `z.string().max(2000)`.                                                                                                                                                                                                                                                                                                                                                                                                                                                      |

---

## 2. models package

### 2.1 File layout (T2)

```
packages/btsu/src/models/
  ids.ts        // ID schemas, branded types, as*Id casts
  common.ts     // TimestampSchema, IsoDateSchema, MoneySchema, CurrencyCodeSchema, AttributeValueSchema, AttributesSchema
  result.ts     // Result, ok, err, isOk, isErr
  errors.ts     // DomainErrorCode, DomainError, domainError
  deps.ts       // Clock, IdGenerator, OpContext, systemClock, randomIdGenerator, fixedClock, sequentialIdGenerator
  category.ts   // CategorySchema, Category, createCategory
  location.ts   // LocationSchema, Location, createLocation
  tag.ts        // TagSchema, Tag, createTag
  item.ts       // ItemStatusSchema, ITEM_STATUSES, PurchaseInfoSchema, ItemSchema, Item, createItem, updateItem
  loan.ts       // LoanSchema, Loan
  movement.ts   // StockMovementSchema (+ variants), StockMovement
  parse.ts      // parseWith + parseItem/parseCategory/...
  validate.ts   // internal aliases for the shared validation helpers from utils-core
  index.ts      // re-exports everything above
  *.test.ts
```

Small additional public names exported alongside the above (as implemented in T2): types `AttributeValue`, `PurchaseInfo`, `QuantityChanged`, `Moved`, `StatusChanged`, `CreateItemInput`, `ItemPatch`, `CreateCategoryInput`, `CreateLocationInput`, `CreateTagInput`, and `QuantityChangeCauseSchema` / `QuantityChangeCause` (`"adjust" | "consume" | "restock"`). `common.ts` also has internal `NameSchema` / `FreeTextSchema`, which are not exported from `index.ts`.

### 2.2 Result and errors

```ts
// result.ts
export type Result<T, E = DomainError> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: E };
export function ok<T>(value: T): { readonly ok: true; readonly value: T };
export function err<E>(error: E): { readonly ok: false; readonly error: E };
export function isOk<T, E>(
  r: Result<T, E>,
): r is { readonly ok: true; readonly value: T };
export function isErr<T, E>(
  r: Result<T, E>,
): r is { readonly ok: false; readonly error: E };

// errors.ts
export type DomainErrorCode =
  | "VALIDATION_FAILED" // schema/parse failure; details.issues contains issues reported by the validator
  | "NOT_FOUND" // repository lookup miss; details.id
  | "INVALID_QUANTITY" // amount/delta not finite, ≤ 0 where > 0 is required, or negative target quantity
  | "INSUFFICIENT_QUANTITY" // the op would make quantity < 0; details.available, details.requested
  | "INVALID_TRANSITION" // status transition not allowed; details.from, details.to
  | "ITEM_NOT_ACTIVE" // the op requires status "active"; details.status
  | "LOAN_MISMATCH" // loan.itemId !== item.id, or the loan is already returned
  | "NO_CHANGE" // the op would not change anything (same location, same status)
  | "CYCLE_DETECTED"; // a tree reparent would create a cycle
export interface DomainError {
  readonly code: DomainErrorCode;
  readonly message: string;
  readonly details?: Readonly<Record<string, unknown>>;
}
export function domainError(
  code: DomainErrorCode,
  message: string,
  details?: Readonly<Record<string, unknown>>,
): DomainError; // omit the details key when undefined
```

### 2.3 Injected dependencies

```ts
// deps.ts
export interface Clock { now(): Timestamp }          // must return toISOString() format
export interface IdGenerator { generate(): string }  // unique, non-empty
export interface OpContext { readonly clock: Clock; readonly ids: IdGenerator }

export const systemClock: Clock;                 // () => new Date().toISOString()
export const randomIdGenerator: IdGenerator;     // () => crypto.randomUUID()  (globalThis.crypto)
export const defaultContext: OpContext;          // { clock: systemClock, ids: randomIdGenerator }
export function fixedClock(at: Timestamp): Clock;                       // always returns `at`
export function sequentialIdGenerator(prefix = "id"): IdGenerator;      // "id-1", "id-2", ... (own counter per instance)
```

### 2.4 Shared value schemas (common.ts)

```ts
TimestampSchema = z.iso.datetime({ precision: 3 });
IsoDateSchema = z.iso.date();
CurrencyCodeSchema = z.string().regex(/^[A-Z]{3}$/);
MoneySchema = z
  .object({
    amount: z.number().int().nonnegative(),
    currency: CurrencyCodeSchema,
  })
  .readonly();
AttributeValueSchema = z.union([z.string(), z.number(), z.boolean(), z.null()]);
AttributesSchema = z.record(z.string(), AttributeValueSchema).readonly(); // custom user-defined fields
export type Timestamp = string;
export type IsoDate = string;
export type Money = z.infer<typeof MoneySchema>;
export type Attributes = z.infer<typeof AttributesSchema>;
```

### 2.5 Entities

Every entity schema is `z.object({...}).readonly()` and is exported as `XSchema`, with type `X = z.infer<typeof XSchema>`. Unknown keys are stripped (zod default).

**Category** (hierarchical)

| field        | type       | notes           |
| ------------ | ---------- | --------------- |
| id           | CategoryId |                 |
| name         | string     | trimmed, 1..200 |
| parentId?    | CategoryId | absent = root   |
| description? | string     | ≤ 2000          |
| createdAt    | Timestamp  |                 |
| updatedAt    | Timestamp  |                 |

**Location** (hierarchical, e.g. House > Kitchen > Shelf 2): same fields as Category, with `id: LocationId` and `parentId?: LocationId`.

**Tag**

| field                | type      | notes                 |
| -------------------- | --------- | --------------------- |
| id                   | TagId     |                       |
| name                 | string    | trimmed, 1..50        |
| color?               | string    | `/^#[0-9a-fA-F]{6}$/` |
| createdAt, updatedAt | Timestamp |                       |

**Item**

| field                | type             | notes                                                       |
| -------------------- | ---------------- | ----------------------------------------------------------- |
| id                   | ItemId           |                                                             |
| name                 | string           | trimmed, 1..200                                             |
| description?         | string           | ≤ 2000                                                      |
| categoryId?          | CategoryId       |                                                             |
| locationId?          | LocationId       |                                                             |
| tagIds               | readonly TagId[] | no duplicates (schema refine); default `[]` in `createItem` |
| quantity             | number           | finite, ≥ 0                                                 |
| unit?                | string           | 1..20, e.g. "pcs", "ml"                                     |
| minQuantity?         | number           | finite, ≥ 0; low-stock threshold                            |
| status               | ItemStatus       |                                                             |
| purchase?            | PurchaseInfo     |                                                             |
| expiresAt?           | IsoDate          | date only                                                   |
| notes?               | string           | ≤ 2000                                                      |
| attributes?          | Attributes       | custom fields                                               |
| createdAt, updatedAt | Timestamp        |                                                             |

```ts
ITEM_STATUSES = ["active", "lent", "lost", "disposed", "archived"] as const
ItemStatusSchema = z.enum(ITEM_STATUSES); type ItemStatus
PurchaseInfoSchema = z.object({ date?: IsoDate, price?: Money, store?: string(1..200) }).readonly()
```

**Loan** (one record per lending; an item has at most one open loan, i.e. one without `returnedAt`)

| field       | type      | notes                            |
| ----------- | --------- | -------------------------------- |
| id          | LoanId    |                                  |
| itemId      | ItemId    |                                  |
| borrower    | string    | trimmed, 1..200 (free text name) |
| lentAt      | Timestamp |                                  |
| dueAt?      | Timestamp |                                  |
| returnedAt? | Timestamp | absent = still lent              |
| notes?      | string    | ≤ 2000                           |

**StockMovement**: an append-only history event. `z.discriminatedUnion("type", [...])`. Every variant has these base fields:

| field   | type          |
| ------- | ------------- |
| id      | MovementId    |
| itemId  | ItemId        |
| at      | Timestamp     |
| reason? | string ≤ 2000 |

| `type`               | extra fields                                                                                                       |
| -------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `"quantity_changed"` | `cause: "adjust" \| "consume" \| "restock"`, `before: number`, `after: number`, `delta: number` (= after − before) |
| `"moved"`            | `from?: LocationId`, `to?: LocationId` (absent = no location)                                                      |
| `"status_changed"`   | `from: ItemStatus`, `to: ItemStatus`, `loanId?: LoanId` (set by lend/return)                                       |

Export the variant schemas as `QuantityChangedSchema`, `MovedSchema` and `StatusChangedSchema`, plus their inferred types.

### 2.6 Factories and parsing (models)

```ts
// item.ts
export type CreateItemInput = {
  name: string; quantity?: number /* default 1 */; status?: ItemStatus /* default "active" */;
  tagIds?: readonly TagId[] /* default [] */;
  // plus every other optional Item field, same types
};
export function createItem(input: CreateItemInput, ctx: OpContext): Result<Item>;
// status "lent" is rejected with VALIDATION_FAILED (path ["status"]): a lent item needs an open Loan, so create it
// as "active" and call lendItem. CreateItemInput["status"] is Exclude<ItemStatus, "lent">. parseItem still accepts "lent".
// An input key whose value is undefined is treated as absent (falls back to the default), the same as omitting it.
// The caller's fields are validated first; on failure → VALIDATION_FAILED without calling clock or ids.
// Then id = asItemId(ctx.ids.generate()); createdAt = updatedAt = ctx.clock.now() (call now() once);
// the result is validated by ItemSchema (an invalid injected clock/id value → VALIDATION_FAILED after the calls).

export type ItemPatch = {
  // descriptive fields only. quantity, status and locationId are changed via core/stock.
  name?: string; description?: string | null; categoryId?: CategoryId | null; tagIds?: readonly TagId[];
  unit?: string | null; minQuantity?: number | null; purchase?: PurchaseInfo | null;
  expiresAt?: IsoDate | null; notes?: string | null; attributes?: Attributes | null;
};
export function updateItem(item: Item, patch: ItemPatch, ctx: OpContext): Result<Item>;
// a key absent from patch (or undefined) = keep; null = remove the key; a value = set. The patched item is
// validated before ctx.clock.now() is called (no clock call on VALIDATION_FAILED); then updatedAt = now.

// category.ts / location.ts / tag.ts
export function createCategory(input: { name: string; parentId?: CategoryId; description?: string }, ctx: OpContext): Result<Category>;
export function createLocation(input: { name: string; parentId?: LocationId; description?: string }, ctx: OpContext): Result<Location>;
export function createTag(input: { name: string; color?: string }, ctx: OpContext): Result<Tag>;
// Same rules as createItem: undefined = absent, input validated before clock/ids are called.
export type TagPatch = { name?: string; color?: string | null };
export function updateTag(tag: Tag, patch: TagPatch, ctx: OpContext): Result<Tag>;
// A key absent from patch (or undefined) = keep; color: null = remove the colour. id and createdAt are kept.
// The patched tag is validated before ctx.clock.now() is called; then updatedAt = now.

// parse.ts
export function parseWith<S extends z.ZodType>(schema: S, input: unknown): Result<z.infer<S>>;
// parseWith also accepts synchronous Standard Schema v1 validators and infers their output type.
// parseWithAsync returns Promise<Result<Output>> and supports async validation.
// Validation failures carry the original validator issues in details.issues.
export const parseItem: (input: unknown) => Result<Item>;  // likewise parseCategory, parseLocation, parseTag, parseLoan, parseStockMovement
```

Loans and movements are created only by core/stock. They have no public factory.

### Valibot schemas

Each package exposes the Valibot versions of its public schemas at `<package>/valibot` (`valibot` is an optional peer dependency; the main entry points never import it). The factories (`createX`, `updateX`) and `parseX` keep validating with the Zod schemas; the Valibot schemas are for validating untrusted data with `parseWith` / `parseWithAsync` or any Standard Schema v1 consumer.

Each Valibot schema must match its Zod counterpart on accepted input, parsed output and output type (a type-level equality test per schema), including these points:

- IDs are branded with the same types as the Zod ones (`ItemId`, …), not Valibot's own `Brand`.
- `readonly()` in Valibot is type-only, so the schemas freeze their output through `frozen()` from `@utakatakyosui/utils-core/valibot`.
- `TimestampSchema` and `IsoDateSchema` use a pattern plus a round-trip through `Date`, because Valibot's `isoTimestamp` / `isoDate` accept other fractional-second lengths, offsets and impossible dates.
- Numbers use `finite()` / `safeInteger()` to reject `Infinity` and unsafe integers like Zod does.
- Cross-field rules keep the Zod issue paths through `forward(check(...))`.

The `issues` in `details` are Valibot's own when a Valibot schema is used; they are not translated to Zod's shape.

---

## 3. core package

### 3.1 core/stock.ts: stock and lifecycle operations

All operations are pure and have the shape `(item, input, ctx: OpContext) => Result<Change>`.

```ts
export type StockChange = {
  readonly item: Item;
  readonly movement: StockMovement;
};
export type LoanChange = StockChange & { readonly loan: Loan };
```

Rules shared by every operation:

- Call `ctx.clock.now()` **once**. Use that value for `item.updatedAt`, `movement.at` and any loan timestamp.
- `movement.id = asMovementId(ctx.ids.generate())`, and `movement.itemId = item.id`.
- Copy `input.reason` to `movement.reason` only when provided.
- Validation failures return `err(...)` and do not call clock or ids.

Status transitions (`ALLOWED_TRANSITIONS`; disposed is terminal):

| from \ to | active          | lent          | lost | disposed | archived |
| --------- | --------------- | ------------- | ---- | -------- | -------- |
| active    | –               | lendItem only | ✓    | ✓        | ✓        |
| lent      | returnItem only | –             | –    | –        | –        |
| lost      | ✓               | –             | –    | ✓        | ✓        |
| archived  | ✓               | –             | ✓    | ✓        | –        |
| disposed  | –               | –             | –    | –        | –        |

```ts
export const ALLOWED_TRANSITIONS: Readonly<Record<ItemStatus, readonly ItemStatus[]>>; // the table above, incl. the lent edges
export function canTransition(from: ItemStatus, to: ItemStatus): boolean;              // lookup in ALLOWED_TRANSITIONS

export function adjustQuantity(item: Item, input: { delta: number; reason?: string }, ctx: OpContext): Result<StockChange>;
//   delta must be finite and ≠ 0, else INVALID_QUANTITY. A non-finite result (overflow) → INVALID_QUANTITY. A result < 0 → INSUFFICIENT_QUANTITY. cause "adjust".
export function setQuantity(item: Item, input: { quantity: number; reason?: string }, ctx: OpContext): Result<StockChange>;
//   quantity finite and ≥ 0, else INVALID_QUANTITY. Same as current → NO_CHANGE. cause "adjust".
export function consume(item: Item, input: { amount: number; reason?: string }, ctx: OpContext): Result<StockChange>;
//   amount finite and > 0, else INVALID_QUANTITY. amount > quantity → INSUFFICIENT_QUANTITY. cause "consume", delta = -amount.
export function restock(item: Item, input: { amount: number; reason?: string }, ctx: OpContext): Result<StockChange>;
//   amount finite and > 0, else INVALID_QUANTITY. A non-finite result (overflow) → INVALID_QUANTITY. cause "restock".
//   adjustQuantity / setQuantity / consume / restock require status "active", else ITEM_NOT_ACTIVE (checked first).
export function moveItem(item: Item, input: { to: LocationId | null; reason?: string }, ctx: OpContext): Result<StockChange>;
//   null = remove locationId. Allowed for any status except "disposed" and "lent" (→ ITEM_NOT_ACTIVE).
//   Same as current (including both absent) → NO_CHANGE. Emits "moved" with from/to (keys omitted when absent).
export function changeStatus(item: Item, input: { to: ItemStatus; reason?: string }, ctx: OpContext): Result<StockChange>;
//   to === from → NO_CHANGE. Transitions to or from "lent" → INVALID_TRANSITION (use lendItem/returnItem).
//   !canTransition → INVALID_TRANSITION. Emits "status_changed".
export function disposeItem(item: Item, input: { reason?: string }, ctx: OpContext): Result<StockChange>;
//   = changeStatus(item, { to: "disposed", reason }, ctx). Quantity is unchanged.
export function lendItem(item: Item, input: { borrower: string; dueAt?: Timestamp; notes?: string; reason?: string }, ctx: OpContext): Result<LoanChange>;
//   status must be "active", else INVALID_TRANSITION. borrower / dueAt / notes / reason are validated before
//   clock/ids are called (→ VALIDATION_FAILED, no calls). Creates a Loan (id = asLoanId(ctx.ids.generate()), generated
//   BEFORE the movement id, lentAt = now) validated by LoanSchema; that check can only fail on an invalid injected
//   clock/id value (→ VALIDATION_FAILED after the calls). Item becomes "lent".
//   Movement: status_changed active→lent with loanId.
export function returnItem(item: Item, loan: Loan, input: { reason?: string }, ctx: OpContext): Result<LoanChange>;
//   Check order: 1) item.status must be "lent", else INVALID_TRANSITION; 2) loan.itemId !== item.id or loan.returnedAt present → LOAN_MISMATCH.
//   loan.returnedAt = now. Item becomes "active". Movement: status_changed lent→active with loanId.
```

### 3.2 core/query.ts: filter, search, sort, aggregate

All functions are pure. Input arrays are never mutated. Each returns a new array or map.

```ts
export type ItemFilter = {
  readonly status?: ItemStatus | readonly ItemStatus[];
  readonly categoryIds?: readonly CategoryId[]; // item.categoryId ∈ list (expand subtrees with tree.getDescendantIds)
  readonly locationIds?: readonly LocationId[];
  readonly tagIds?: readonly TagId[]; // item must have ALL of these tags
  readonly anyTagIds?: readonly TagId[]; // item must have AT LEAST ONE of these
  readonly text?: string; // same semantics as searchItems
  readonly minQuantity?: number; // inclusive
  readonly maxQuantity?: number; // inclusive
  readonly hasExpiry?: boolean;
};
export function filterItems(items: readonly Item[], filter: ItemFilter): Item[];
// Criteria are combined with AND. Absent or empty-array criteria are ignored. Original order is kept.

export function searchItems(items: readonly Item[], query: string): Item[];
// The query is NFKC-normalized, lower-cased and split on whitespace. Every term must be a substring of the
// haystack: name, description, notes, unit, purchase.store and the string values of attributes,
// with the same normalization applied. An empty or blank query returns all items. Original order is kept.

export type ItemSortKey =
  | "name"
  | "quantity"
  | "createdAt"
  | "updatedAt"
  | "expiresAt";
export type SortOrder = "asc" | "desc";
export function sortItems(
  items: readonly Item[],
  key: ItemSortKey,
  order: SortOrder = "asc",
): Item[];
// Stable. "name" uses a.localeCompare(b, "ja", { numeric: true, sensitivity: "base" }).
// Items whose key is absent (expiresAt) always sort LAST, whatever the order. Ties are broken by id ascending.

export function groupBy<K>(
  items: readonly Item[],
  keyOf: (item: Item) => K,
): Map<K, Item[]>; // insertion order of first occurrence
export function groupByCategory(
  items: readonly Item[],
): Map<CategoryId | null, Item[]>; // null = no category
export function groupByLocation(
  items: readonly Item[],
): Map<LocationId | null, Item[]>;
export function groupByStatus(
  items: readonly Item[],
): Record<ItemStatus, Item[]>; // every status key present

export function expiringWithin(
  items: readonly Item[],
  days: number,
  now: Timestamp,
): Item[];
// Returns items with expiresAt ≤ (UTC date of now + days), already expired ones included, and status not in
// {disposed, lost}. The result is sorted by expiresAt ascending. Compare YYYY-MM-DD strings.
export function expired(items: readonly Item[], now: Timestamp): Item[]; // expiresAt < UTC date of now; same status exclusion
export function lowStock(
  items: readonly Item[],
  defaultThreshold?: number,
): Item[];
// Status "active" and quantity ≤ (item.minQuantity ?? defaultThreshold). Items with no threshold are excluded.
export function totalQuantity(items: readonly Item[]): number;
export function activeLoans(loans: readonly Loan[]): Loan[]; // no returnedAt
export function overdueLoans(loans: readonly Loan[], now: Timestamp): Loan[]; // active and dueAt < now
```

### 3.3 core/tree.ts: Category and Location hierarchy

Generic over any node with `id`, an optional `parentId` and `name`. Every function must terminate on cyclic or dangling input: track visited ids.

```ts
export type TreeEntity<Id extends string> = {
  readonly id: Id;
  readonly parentId?: Id;
  readonly name: string;
};
export type TreeNode<T> = {
  readonly node: T;
  readonly children: readonly TreeNode<T>[];
};

export function buildTree<Id extends string, T extends TreeEntity<Id>>(
  nodes: readonly T[],
): TreeNode<T>[];
// A node whose parentId is absent, or refers to a missing id, is a root. Siblings are sorted by name
// (localeCompare "ja", numeric), then by id. Nodes that sit on a cycle are omitted.
export function getDescendantIds<Id extends string, T extends TreeEntity<Id>>(
  nodes: readonly T[],
  id: Id,
): Id[];
// All descendants excluding `id` itself, breadth-first.
export function getPath<Id extends string, T extends TreeEntity<Id>>(
  nodes: readonly T[],
  id: Id,
): T[];
// From the root to the node (inclusive). [] if id is not found. Stops at a missing parent or a cycle.
export function wouldCreateCycle<Id extends string, T extends TreeEntity<Id>>(
  nodes: readonly T[],
  id: Id,
  newParentId: Id,
): boolean;
// true if newParentId === id or newParentId is a descendant of id.
export function reparent<
  Id extends string,
  T extends TreeEntity<Id> & { readonly updatedAt: Timestamp },
>(
  nodes: readonly T[],
  id: Id,
  newParentId: Id | null,
  ctx: Pick<OpContext, "clock">,
): Result<T>;
// NOT_FOUND if id (or a non-null newParentId) is missing. CYCLE_DETECTED if wouldCreateCycle.
// Same parent → NO_CHANGE. null removes the parentId key. updatedAt = now. Returns only the updated node.
```

### 3.4 core/repository.ts: persistence port and in-memory implementation

```ts
export interface Repository<T extends { readonly id: Id }, Id extends string> {
  get(id: Id): Promise<T | undefined>;
  list(predicate?: (entity: T) => boolean): Promise<T[]>; // insertion order (first save of each id)
  save(entity: T): Promise<void>; // upsert; overwriting keeps the original position
  delete(id: Id): Promise<boolean>; // true if something was removed
}
export function createInMemoryRepository<
  T extends { readonly id: Id },
  Id extends string,
>(initial?: Iterable<T>): Repository<T, Id>;
// Backed by a Map. Stores and returns structuredClone copies, so callers cannot mutate stored state.

export async function getOrError<
  T extends { readonly id: Id },
  Id extends string,
>(repo: Repository<T, Id>, id: Id, entityName: string): Promise<Result<T>>; // NOT_FOUND with details { entity: entityName, id }

export interface InventoryStore {
  readonly items: Repository<Item, ItemId>;
  readonly categories: Repository<Category, CategoryId>;
  readonly locations: Repository<Location, LocationId>;
  readonly tags: Repository<Tag, TagId>;
  readonly loans: Repository<Loan, LoanId>;
  readonly movements: Repository<StockMovement, MovementId>;
  transaction?<T>(fn: (tx: InventoryStore) => Promise<T>): Promise<T>;
  // Optional. commitChange runs its writes inside it against tx; a rejection rolls back all of them.
}
export function createInMemoryStore(seed?: {
  items?: Iterable<Item>;
  categories?: Iterable<Category>;
  locations?: Iterable<Location>;
  tags?: Iterable<Tag>;
  loans?: Iterable<Loan>;
  movements?: Iterable<StockMovement>;
}): InventoryStore;
// Provides transaction via whole-store snapshot/restore (not isolated).
// tx is the store it was called on; repositories replaced via spread are not snapshotted.

export async function commitChange(
  store: InventoryStore,
  change: {
    readonly item: Item;
    readonly movement: StockMovement;
    readonly loan?: Loan;
  },
): Promise<void>;
// Saves the item, upserts the movement by id and saves the loan if present.
// Runs inside store.transaction (writing to tx) when present; otherwise the writes are sequential with no rollback.
// Retrying the same change is safe: the movement is not duplicated.
// Structurally compatible with stock's StockChange and LoanChange without importing them.
export async function historyOf(
  store: InventoryStore,
  itemId: ItemId,
): Promise<StockMovement[]>;
// Movements for the item, sorted by `at` ascending, then by insertion order.
```

### 3.5 core/index.ts

```ts
export * from "./stock.js";
export * from "./query.js";
export * from "./tree.js";
export * from "./repository.js";
```

Models and core are entry points of the same `@utakatakyosui/btsu` package. Import models from `@utakatakyosui/btsu/models` (or the package root), and domain operations from `@utakatakyosui/btsu/core`. Core also exports `persist` and generic repository helpers for compatibility; new shared imports should use `@utakatakyosui/utils-core` directly.

---

## 4. Testing guidance

- Use `fixedClock("2026-01-01T00:00:00.000Z")` and `sequentialIdGenerator()` from models for deterministic tests.
- Build fixtures through the models factories (`createItem(...)`, then unwrap with `if (!r.ok) throw ...`), or as literal objects that pass `ItemSchema.parse`.
- For each function, cover the success path, every error code listed for it, and the fact that its input was not mutated.
