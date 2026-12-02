import {
  domainError,
  err,
  type OpContext,
  ok,
  parseWith,
  type Result,
  type Timestamp,
} from "@utakatakyosui/utils-core";
import {
  asLoanId,
  asMovementId,
  type Item,
  type ItemStatus,
  type Loan,
  LoanSchema,
  type LocationId,
  type QuantityChangeCause,
  QuantityChangedSchema,
  type StockMovement,
} from "../models/index.js";

/**
 * Successful result of a stock operation: the updated item plus the history event describing the change.
 *
 * @remarks
 * Nothing is persisted yet. Save it with {@link commitChange} (or save `item` and `movement` yourself).
 * `item` is a new object (the input item is never mutated) with `updatedAt === movement.at`.
 * `movement.itemId === item.id`.
 */
export type StockChange = {
  /** The item after the operation (new object, `updatedAt` = the operation time). */
  readonly item: Item;
  /** The history event to append. Its `type` is `"quantity_changed"`, `"moved"` or `"status_changed"`. */
  readonly movement: StockMovement;
};

/**
 * Successful result of {@link lendItem} / {@link returnItem}: a {@link StockChange} plus the loan.
 *
 * @remarks
 * `loan` is the newly created loan (lend) or the same loan with `returnedAt` set (return).
 * `movement` is a `"status_changed"` event whose `loanId === loan.id`.
 * Persist all three with {@link commitChange}; it saves the loan too.
 */
export type LoanChange = StockChange & {
  /** Created loan (lend) or the closed loan with `returnedAt = now` (return). */
  readonly loan: Loan;
};

/**
 * Allowed item status transitions, keyed by the current status. `disposed` is terminal.
 *
 * @remarks
 * - `active` → `lent` (via {@link lendItem} only), `lost`, `disposed`, `archived`
 * - `lent` → `active` (via {@link returnItem} only)
 * - `lost` → `active`, `disposed`, `archived`
 * - `archived` → `active`, `lost`, `disposed`
 * - `disposed` → (none)
 *
 * The `active → lent` and `lent → active` edges are listed here but {@link changeStatus} rejects them;
 * a lent item cannot become lost/disposed/archived until it is returned.
 *
 * @see {@link canTransition}
 */
export const ALLOWED_TRANSITIONS: Readonly<
  Record<ItemStatus, readonly ItemStatus[]>
> = Object.freeze({
  active: Object.freeze(["lent", "lost", "disposed", "archived"] as const),
  lent: Object.freeze(["active"] as const),
  lost: Object.freeze(["active", "disposed", "archived"] as const),
  archived: Object.freeze(["active", "lost", "disposed"] as const),
  disposed: Object.freeze([] as const),
});

/**
 * Returns whether `from → to` is an edge of {@link ALLOWED_TRANSITIONS}.
 *
 * @remarks
 * Returns `true` for `active → lent` and `lent → active`, but those edges are only performed by
 * {@link lendItem} / {@link returnItem}; {@link changeStatus} rejects them. Returns `false` for `from === to`.
 * Use it to enable/disable status choices in a UI.
 *
 * @example
 * ```ts
 * canTransition("active", "archived"); // true
 * canTransition("disposed", "active"); // false
 * ```
 */
export function canTransition(from: ItemStatus, to: ItemStatus): boolean {
  return ALLOWED_TRANSITIONS[from].includes(to);
}

// ---------------------------------------------------------------------------
// internal helpers

type ReasonInput = { readonly reason?: string };

const ReasonOnlySchema = QuantityChangedSchema.unwrap().pick({ reason: true });
const LoanInputSchema = LoanSchema.unwrap().pick({
  borrower: true,
  dueAt: true,
  notes: true,
});

/** Validates `reason` (≤ 2000 chars, same rule as the movement schema) before any clock/id call. */
function validateReason(input: ReasonInput): Result<undefined> {
  if (input.reason === undefined) return ok(undefined);
  const r = parseWith(ReasonOnlySchema, { reason: input.reason });
  return r.ok ? ok(undefined) : r;
}

function reasonField(input: ReasonInput): { reason?: string } {
  return input.reason === undefined ? {} : { reason: input.reason };
}

function isFiniteNumber(n: unknown): n is number {
  return typeof n === "number" && Number.isFinite(n);
}

function overflow(
  quantity: number,
  change: Readonly<Record<string, unknown>>,
): Result<never> {
  return invalidQuantity("resulting quantity is not finite", {
    quantity,
    ...change,
  });
}

function notActive(item: Item): Result<never> {
  return err(
    domainError("ITEM_NOT_ACTIVE", `item status is "${item.status}"`, {
      status: item.status,
    }),
  );
}

function invalidQuantity(
  message: string,
  details: Readonly<Record<string, unknown>>,
): Result<never> {
  return err(domainError("INVALID_QUANTITY", message, details));
}

function invalidTransition(from: ItemStatus, to: ItemStatus): Result<never> {
  return err(
    domainError(
      "INVALID_TRANSITION",
      `transition "${from}" → "${to}" is not allowed`,
      { from, to },
    ),
  );
}

function insufficient(available: number, requested: number): Result<never> {
  return err(
    domainError(
      "INSUFFICIENT_QUANTITY",
      `requested ${requested} but only ${available} available`,
      { available, requested },
    ),
  );
}

/**
 * Builds the quantity change. All validation must have happened already.
 * Calls clock once and ids once.
 */
function applyQuantity(
  item: Item,
  after: number,
  delta: number,
  cause: QuantityChangeCause,
  input: ReasonInput,
  ctx: OpContext,
): Result<StockChange> {
  const now = ctx.clock.now();
  const movement: StockMovement = {
    id: asMovementId(ctx.ids.generate()),
    itemId: item.id,
    at: now,
    ...reasonField(input),
    type: "quantity_changed",
    cause,
    before: item.quantity,
    after,
    delta,
  };
  return ok({ item: { ...item, quantity: after, updatedAt: now }, movement });
}

// ---------------------------------------------------------------------------
// quantity operations (require status "active")

/**
 * Adds a signed `delta` to the quantity (a stock-take correction). Movement cause `"adjust"`.
 *
 * @remarks
 * Choosing a quantity operation (all require status `"active"`):
 * - {@link consume}: used up / removed `amount` (> 0). Cause `"consume"`.
 * - {@link restock}: bought / added `amount` (> 0). Cause `"restock"`.
 * - {@link adjustQuantity}: correction by a signed difference. Cause `"adjust"`.
 * - {@link setQuantity}: correction to an absolute counted value. Cause `"adjust"`.
 *
 * Errors, in check order:
 * 1. `ITEM_NOT_ACTIVE`: `item.status !== "active"`.
 * 2. `INVALID_QUANTITY`: `delta` is not finite or is `0`.
 * 3. `VALIDATION_FAILED`: `reason` longer than 2000 characters.
 * 4. `INVALID_QUANTITY`: `item.quantity + delta` is not finite (overflow).
 * 5. `INSUFFICIENT_QUANTITY`: result `< 0` (`details: { available, requested: -delta }`).
 *
 * On success: `movement` is `{ type: "quantity_changed", cause: "adjust", before, after, delta }` with
 * `after = item.quantity + delta` (no rounding; `after - before` may differ from `delta` by floating-point
 * error). `ctx.clock.now()` and `ctx.ids.generate()` are each called once, only on success. `item` is not mutated.
 * Next step: persist with {@link commitChange}.
 *
 * @param item - Current item; must be `"active"`.
 * @param input - `delta`: finite, non-zero, may be negative. `reason`: optional note (≤ 2000 chars) copied to the movement.
 * @param ctx - Clock and id generator (e.g. `defaultContext` from `@utakatakyosui/btsu/models`).
 * @returns `ok(StockChange)` or `err(DomainError)` with one of the codes above.
 *
 * @example
 * ```ts
 * const r = adjustQuantity(item, { delta: -1, reason: "stock-take" }, defaultContext);
 * if (r.ok) await commitChange(store, r.value);
 * ```
 */
export function adjustQuantity(
  item: Item,
  input: { delta: number; reason?: string },
  ctx: OpContext,
): Result<StockChange> {
  if (item.status !== "active") return notActive(item);
  if (!isFiniteNumber(input.delta) || input.delta === 0) {
    return invalidQuantity("delta must be a finite non-zero number", {
      delta: input.delta,
    });
  }
  const reason = validateReason(input);
  if (!reason.ok) return reason;
  const after = item.quantity + input.delta;
  if (!Number.isFinite(after)) {
    return overflow(item.quantity, { delta: input.delta });
  }
  if (after < 0) return insufficient(item.quantity, -input.delta);
  return applyQuantity(item, after, input.delta, "adjust", input, ctx);
}

/**
 * Sets the quantity to an absolute value (e.g. the result of a physical count). Movement cause `"adjust"`.
 *
 * @remarks
 * Errors, in check order:
 * 1. `ITEM_NOT_ACTIVE`: `item.status !== "active"`.
 * 2. `INVALID_QUANTITY`: `quantity` is not finite or is `< 0`.
 * 3. `VALIDATION_FAILED`: `reason` longer than 2000 characters.
 * 4. `NO_CHANGE`: `quantity === item.quantity` (treat as a no-op, not a failure, if appropriate).
 *
 * On success: `movement` is `{ type: "quantity_changed", cause: "adjust", before, after: quantity,
 * delta: quantity - before }`. `ctx.clock.now()` and `ctx.ids.generate()` are each called once, only on
 * success. `item` is not mutated. Next step: persist with {@link commitChange}.
 *
 * @param item - Current item; must be `"active"`.
 * @param input - `quantity`: finite, `≥ 0`. `reason`: optional note (≤ 2000 chars).
 * @param ctx - Clock and id generator.
 * @returns `ok(StockChange)` or `err(DomainError)` with one of the codes above.
 * @see {@link adjustQuantity} for the decision guide between quantity operations.
 *
 * @example
 * ```ts
 * const r = setQuantity(item, { quantity: 12 }, defaultContext);
 * if (r.ok) await commitChange(store, r.value);
 * else if (r.error.code !== "NO_CHANGE") console.error(r.error.message);
 * ```
 */
export function setQuantity(
  item: Item,
  input: { quantity: number; reason?: string },
  ctx: OpContext,
): Result<StockChange> {
  if (item.status !== "active") return notActive(item);
  if (!isFiniteNumber(input.quantity) || input.quantity < 0) {
    return invalidQuantity("quantity must be a finite number ≥ 0", {
      quantity: input.quantity,
    });
  }
  const reason = validateReason(input);
  if (!reason.ok) return reason;
  if (input.quantity === item.quantity) {
    return err(
      domainError("NO_CHANGE", "quantity is already the requested value", {
        quantity: item.quantity,
      }),
    );
  }
  return applyQuantity(
    item,
    input.quantity,
    input.quantity - item.quantity,
    "adjust",
    input,
    ctx,
  );
}

/**
 * Decreases the quantity by `amount` because it was used up or removed. Movement cause `"consume"`.
 *
 * @remarks
 * Errors, in check order:
 * 1. `ITEM_NOT_ACTIVE`: `item.status !== "active"`.
 * 2. `INVALID_QUANTITY`: `amount` is not finite or is `≤ 0`.
 * 3. `VALIDATION_FAILED`: `reason` longer than 2000 characters.
 * 4. `INSUFFICIENT_QUANTITY`: `amount > item.quantity` (`details: { available, requested: amount }`).
 *
 * Consuming exactly the whole quantity is allowed (result `0`); the status stays `"active"`.
 * On success: `movement` is `{ type: "quantity_changed", cause: "consume", before, after: before - amount,
 * delta: -amount }`. `ctx.clock.now()` and `ctx.ids.generate()` are each called once, only on success.
 * `item` is not mutated. Next step: persist with {@link commitChange}.
 *
 * @param item - Current item; must be `"active"`.
 * @param input - `amount`: finite, `> 0` (a positive number, not a negative delta). `reason`: optional note (≤ 2000 chars).
 * @param ctx - Clock and id generator.
 * @returns `ok(StockChange)` or `err(DomainError)` with one of the codes above.
 * @see {@link adjustQuantity} for the decision guide between quantity operations.
 *
 * @example
 * ```ts
 * const ctx = { clock: fixedClock("2026-01-01T00:00:00.000Z"), ids: sequentialIdGenerator("mv") };
 * const r = consume(item, { amount: 2, reason: "used for dinner" }, ctx);
 * if (!r.ok && r.error.code === "INSUFFICIENT_QUANTITY") {
 *   // r.error.details: { available, requested }
 * }
 * ```
 */
export function consume(
  item: Item,
  input: { amount: number; reason?: string },
  ctx: OpContext,
): Result<StockChange> {
  if (item.status !== "active") return notActive(item);
  if (!isFiniteNumber(input.amount) || input.amount <= 0) {
    return invalidQuantity("amount must be a finite number > 0", {
      amount: input.amount,
    });
  }
  const reason = validateReason(input);
  if (!reason.ok) return reason;
  if (input.amount > item.quantity) {
    return insufficient(item.quantity, input.amount);
  }
  return applyQuantity(
    item,
    item.quantity - input.amount,
    -input.amount,
    "consume",
    input,
    ctx,
  );
}

/**
 * Increases the quantity by `amount` because more was bought or added. Movement cause `"restock"`.
 *
 * @remarks
 * Errors, in check order:
 * 1. `ITEM_NOT_ACTIVE`: `item.status !== "active"`.
 * 2. `INVALID_QUANTITY`: `amount` is not finite or is `≤ 0`.
 * 3. `VALIDATION_FAILED`: `reason` longer than 2000 characters.
 * 4. `INVALID_QUANTITY`: `item.quantity + amount` is not finite (overflow).
 *
 * On success: `movement` is `{ type: "quantity_changed", cause: "restock", before, after: before + amount,
 * delta: amount }`. `ctx.clock.now()` and `ctx.ids.generate()` are each called once, only on success.
 * `item` is not mutated. Next step: persist with {@link commitChange}.
 *
 * @param item - Current item; must be `"active"`.
 * @param input - `amount`: finite, `> 0`. `reason`: optional note (≤ 2000 chars).
 * @param ctx - Clock and id generator.
 * @returns `ok(StockChange)` or `err(DomainError)` with one of the codes above.
 * @see {@link adjustQuantity} for the decision guide between quantity operations.
 *
 * @example
 * ```ts
 * const r = restock(item, { amount: 6, reason: "bought a pack" }, defaultContext);
 * if (r.ok) await commitChange(store, r.value);
 * ```
 */
export function restock(
  item: Item,
  input: { amount: number; reason?: string },
  ctx: OpContext,
): Result<StockChange> {
  if (item.status !== "active") return notActive(item);
  if (!isFiniteNumber(input.amount) || input.amount <= 0) {
    return invalidQuantity("amount must be a finite number > 0", {
      amount: input.amount,
    });
  }
  const reason = validateReason(input);
  if (!reason.ok) return reason;
  const after = item.quantity + input.amount;
  if (!Number.isFinite(after)) {
    return overflow(item.quantity, { amount: input.amount });
  }
  return applyQuantity(item, after, input.amount, "restock", input, ctx);
}

// ---------------------------------------------------------------------------
// location

/**
 * Moves the item to location `to`, or clears its location when `to` is `null`.
 *
 * @remarks
 * Allowed for status `"active"`, `"lost"` and `"archived"`. `to` is not checked against existing
 * locations; verify it yourself (e.g. with {@link getOrError}) if needed.
 *
 * Errors, in check order:
 * 1. `ITEM_NOT_ACTIVE`: status is `"disposed"` or `"lent"` (return a lent item first with {@link returnItem}).
 * 2. `VALIDATION_FAILED`: `reason` longer than 2000 characters.
 * 3. `NO_CHANGE`: already at `to` (including no location and `to: null`).
 *
 * On success: `item.locationId` is set to `to`, or the key is removed for `null`. `movement` is
 * `{ type: "moved", from?, to? }`, where `from`/`to` keys are omitted when there was / will be no location.
 * Quantity and status are unchanged. `ctx.clock.now()` and `ctx.ids.generate()` are each called once,
 * only on success. `item` is not mutated. Next step: persist with {@link commitChange}.
 *
 * @param item - Current item; not `"disposed"` or `"lent"`.
 * @param input - `to`: a branded `LocationId`, or `null` to clear. `reason`: optional note (≤ 2000 chars).
 * @param ctx - Clock and id generator.
 * @returns `ok(StockChange)` or `err(DomainError)` with one of the codes above.
 *
 * @example
 * ```ts
 * const r = moveItem(item, { to: asLocationId("loc-kitchen") }, defaultContext);
 * if (r.ok) await commitChange(store, r.value);
 * ```
 */
export function moveItem(
  item: Item,
  input: { to: LocationId | null; reason?: string },
  ctx: OpContext,
): Result<StockChange> {
  if (item.status === "disposed" || item.status === "lent") {
    return notActive(item);
  }
  const reason = validateReason(input);
  if (!reason.ok) return reason;
  const from = item.locationId;
  const to = input.to ?? undefined;
  if (from === to) {
    return err(
      domainError("NO_CHANGE", "item is already at that location", {
        locationId: from ?? null,
      }),
    );
  }
  const now = ctx.clock.now();
  const movement: StockMovement = {
    id: asMovementId(ctx.ids.generate()),
    itemId: item.id,
    at: now,
    ...reasonField(input),
    type: "moved",
    ...(from === undefined ? {} : { from }),
    ...(to === undefined ? {} : { to }),
  };
  const { locationId: _removed, ...rest } = item;
  const next: Item =
    to === undefined
      ? { ...rest, updatedAt: now }
      : { ...rest, locationId: to, updatedAt: now };
  return ok({ item: next, movement });
}

// ---------------------------------------------------------------------------
// status

/**
 * Changes the item status along {@link ALLOWED_TRANSITIONS} (lost, found, archived, disposed, ...), except lending.
 *
 * @remarks
 * Choosing a status operation:
 * - Lend to someone: {@link lendItem}; get it back: {@link returnItem}. `changeStatus` rejects any
 *   transition to or from `"lent"`.
 * - Throw away / give away: {@link disposeItem} (same as `changeStatus` with `to: "disposed"`; terminal).
 * - Anything else (`"lost"`, `"archived"`, back to `"active"`): `changeStatus`.
 * - To dispose or archive a lent item, call {@link returnItem} first.
 *
 * Errors, in check order:
 * 1. `NO_CHANGE`: `to === item.status`.
 * 2. `INVALID_TRANSITION`: `to` or the current status is `"lent"`, or `!canTransition(from, to)`
 *    (`details: { from, to }`). `"disposed"` items can never change.
 * 3. `VALIDATION_FAILED`: `reason` longer than 2000 characters.
 *
 * On success: `item.status = to`; quantity and location are unchanged. `movement` is
 * `{ type: "status_changed", from, to }` (no `loanId`). `ctx.clock.now()` and `ctx.ids.generate()` are each
 * called once, only on success. `item` is not mutated. Next step: persist with {@link commitChange}.
 *
 * @param item - Current item.
 * @param input - `to`: target status (not `"lent"`). `reason`: optional note (≤ 2000 chars).
 * @param ctx - Clock and id generator.
 * @returns `ok(StockChange)` or `err(DomainError)` with one of the codes above.
 *
 * @example
 * ```ts
 * const r = changeStatus(item, { to: "lost", reason: "not found at home" }, defaultContext);
 * if (r.ok) await commitChange(store, r.value);
 * ```
 */
export function changeStatus(
  item: Item,
  input: { to: ItemStatus; reason?: string },
  ctx: OpContext,
): Result<StockChange> {
  const from = item.status;
  const to = input.to;
  if (from === to) {
    return err(
      domainError("NO_CHANGE", `item status is already "${from}"`, {
        status: from,
      }),
    );
  }
  if (from === "lent" || to === "lent" || !canTransition(from, to)) {
    return invalidTransition(from, to);
  }
  const reason = validateReason(input);
  if (!reason.ok) return reason;
  const now = ctx.clock.now();
  const movement: StockMovement = {
    id: asMovementId(ctx.ids.generate()),
    itemId: item.id,
    at: now,
    ...reasonField(input),
    type: "status_changed",
    from,
    to,
  };
  return ok({ item: { ...item, status: to, updatedAt: now }, movement });
}

/**
 * Marks the item as disposed (thrown away, sold, given away). `"disposed"` is terminal.
 *
 * @remarks
 * Exactly `changeStatus(item, { to: "disposed", reason }, ctx)`, so it has the same errors and check order:
 * `NO_CHANGE` (already disposed) → `INVALID_TRANSITION` (item is `"lent"`; call {@link returnItem} first)
 * → `VALIDATION_FAILED` (`reason` > 2000 chars). Allowed from `"active"`, `"lost"` and `"archived"`.
 *
 * Quantity and location are unchanged (use {@link consume} instead to just use up stock).
 * The item is kept, not deleted; afterwards no stock operation succeeds on it.
 * `ctx.clock.now()` and `ctx.ids.generate()` are each called once, only on success. `item` is not mutated.
 * Next step: persist with {@link commitChange}.
 *
 * @param item - Current item; not `"lent"` or `"disposed"`.
 * @param input - `reason`: optional note (≤ 2000 chars).
 * @param ctx - Clock and id generator.
 * @returns `ok(StockChange)` with a `"status_changed"` movement to `"disposed"`, or `err(DomainError)`.
 * @see {@link changeStatus}
 *
 * @example
 * ```ts
 * const r = disposeItem(item, { reason: "broken" }, defaultContext);
 * if (r.ok) await commitChange(store, r.value);
 * ```
 */
export function disposeItem(
  item: Item,
  input: { reason?: string },
  ctx: OpContext,
): Result<StockChange> {
  return changeStatus(item, { to: "disposed", ...reasonField(input) }, ctx);
}

// ---------------------------------------------------------------------------
// loans

/**
 * Lends an active item to `borrower`: creates a new open {@link Loan} and sets the item status to `"lent"`.
 *
 * @remarks
 * Errors, in check order:
 * 1. `INVALID_TRANSITION`: `item.status !== "active"` (note: not `ITEM_NOT_ACTIVE`; `details: { from, to: "lent" }`).
 * 2. `VALIDATION_FAILED`: `borrower` blank or > 200 chars after trimming, `dueAt` not a
 *    `toISOString()` timestamp, or `notes` > 2000 chars.
 * 3. `VALIDATION_FAILED`: `reason` longer than 2000 characters.
 * 4. `VALIDATION_FAILED`: the built loan fails `LoanSchema` (only if the injected clock/ids return invalid
 *    values). This is the one check that runs after `ctx.clock.now()` / `ctx.ids.generate()` were called.
 *
 * On success: `loan` is `{ id, itemId: item.id, borrower (trimmed), dueAt?, notes?, lentAt: now }` with no
 * `returnedAt`. `item.status = "lent"`. `movement` is `{ type: "status_changed", from: "active", to: "lent",
 * loanId: loan.id }`. `lentAt === item.updatedAt === movement.at`. `ctx.clock.now()` is called once and
 * `ctx.ids.generate()` twice (loan id first, then movement id). `item` is not mutated.
 * `dueAt` is not compared with `lentAt` (a past due date is accepted).
 *
 * Success describes the changes to save. Await {@link commitChange} to save the item, movement and loan.
 * Keep the loan id:
 * the item can only be returned with {@link returnItem} and that loan. While lent, quantity operations,
 * {@link moveItem}, {@link changeStatus} and {@link disposeItem} all fail.
 *
 * @param item - Current item; must be `"active"`.
 * @param input - `borrower`: free-text name (required). `dueAt`: optional due timestamp
 *   (`Date.prototype.toISOString()` format). `notes`: stored on the loan. `reason`: stored on the movement.
 * @param ctx - Clock and id generator.
 * @returns `ok(LoanChange)` or `err(DomainError)` with one of the codes above.
 * @see {@link overdueLoans}, {@link activeLoans}
 *
 * @example
 * ```ts
 * const r = lendItem(item, { borrower: "Sato", dueAt: "2026-02-01T00:00:00.000Z" }, defaultContext);
 * if (r.ok) {
 *   await commitChange(store, r.value);
 *   const loanId = r.value.loan.id; // needed later for returnItem
 * }
 * ```
 */
export function lendItem(
  item: Item,
  input: {
    borrower: string;
    dueAt?: Timestamp;
    notes?: string;
    reason?: string;
  },
  ctx: OpContext,
): Result<LoanChange> {
  if (item.status !== "active") return invalidTransition(item.status, "lent");
  const fields = parseWith(LoanInputSchema, {
    borrower: input.borrower,
    ...(input.dueAt === undefined ? {} : { dueAt: input.dueAt }),
    ...(input.notes === undefined ? {} : { notes: input.notes }),
  });
  if (!fields.ok) return fields;
  const reason = validateReason(input);
  if (!reason.ok) return reason;

  const now = ctx.clock.now();
  const loanResult = parseWith(LoanSchema, {
    id: asLoanId(ctx.ids.generate()),
    itemId: item.id,
    ...fields.value,
    lentAt: now,
  });
  if (!loanResult.ok) return loanResult;
  const loan = loanResult.value;
  const movement: StockMovement = {
    id: asMovementId(ctx.ids.generate()),
    itemId: item.id,
    at: now,
    ...reasonField(input),
    type: "status_changed",
    from: "active",
    to: "lent",
    loanId: loan.id,
  };
  return ok({
    item: { ...item, status: "lent", updatedAt: now },
    movement,
    loan,
  });
}

/**
 * Takes back a lent item: closes `loan` (`returnedAt = now`) and sets the item status back to `"active"`.
 *
 * @remarks
 * Find the open loan with `activeLoans(await store.loans.list((l) => l.itemId === item.id))`.
 *
 * Errors, in check order:
 * 1. `INVALID_TRANSITION`: `item.status !== "lent"` (`details: { from, to: "active" }`).
 * 2. `LOAN_MISMATCH`: `loan.itemId !== item.id`, or `loan.returnedAt` is already set.
 * 3. `VALIDATION_FAILED`: `reason` longer than 2000 characters.
 *
 * On success: `loan` is a copy with `returnedAt: now`; `item.status = "active"`; `movement` is
 * `{ type: "status_changed", from: "lent", to: "active", loanId: loan.id }`. `ctx.clock.now()` and
 * `ctx.ids.generate()` are each called once, only on success. `item` and `loan` are not mutated.
 * Next step: persist with {@link commitChange} (it overwrites the stored loan).
 *
 * @param item - Current item; must be `"lent"`.
 * @param loan - The item's open loan (same `itemId`, no `returnedAt`).
 * @param input - `reason`: optional note (≤ 2000 chars) stored on the movement.
 * @param ctx - Clock and id generator.
 * @returns `ok(LoanChange)` or `err(DomainError)` with one of the codes above.
 * @see {@link lendItem}
 *
 * @example
 * ```ts
 * const r = returnItem(lentItem, loan, {}, defaultContext);
 * if (r.ok) await commitChange(store, r.value);
 * ```
 */
export function returnItem(
  item: Item,
  loan: Loan,
  input: { reason?: string },
  ctx: OpContext,
): Result<LoanChange> {
  if (item.status !== "lent") return invalidTransition(item.status, "active");
  if (loan.itemId !== item.id) {
    return err(
      domainError("LOAN_MISMATCH", "loan belongs to another item", {
        loanId: loan.id,
        loanItemId: loan.itemId,
        itemId: item.id,
      }),
    );
  }
  if (loan.returnedAt !== undefined) {
    return err(
      domainError("LOAN_MISMATCH", "loan is already returned", {
        loanId: loan.id,
        returnedAt: loan.returnedAt,
      }),
    );
  }
  const reason = validateReason(input);
  if (!reason.ok) return reason;

  const now = ctx.clock.now();
  const movement: StockMovement = {
    id: asMovementId(ctx.ids.generate()),
    itemId: item.id,
    at: now,
    ...reasonField(input),
    type: "status_changed",
    from: "lent",
    to: "active",
    loanId: loan.id,
  };
  return ok({
    item: { ...item, status: "active", updatedAt: now },
    movement,
    loan: { ...loan, returnedAt: now },
  });
}
