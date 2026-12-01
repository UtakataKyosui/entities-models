import {
  asLoanId,
  asMovementId,
  domainError,
  err,
  type Item,
  type ItemStatus,
  type Loan,
  LoanSchema,
  type LocationId,
  type OpContext,
  ok,
  parseWith,
  type QuantityChangeCause,
  QuantityChangedSchema,
  type Result,
  type StockMovement,
  type Timestamp,
} from "@entities-models/models";

/** The updated item plus the history event that describes the change. */
export type StockChange = {
  readonly item: Item;
  readonly movement: StockMovement;
};

/** A StockChange that also carries the created (lend) or closed (return) loan. */
export type LoanChange = StockChange & { readonly loan: Loan };

/**
 * Allowed status transitions. `disposed` is terminal.
 * The `active → lent` and `lent → active` edges are only reachable through
 * {@link lendItem} and {@link returnItem}; {@link changeStatus} rejects them.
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

/** Lookup in {@link ALLOWED_TRANSITIONS}. */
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
 * Adds `delta` (may be negative) to the quantity. cause "adjust".
 *
 * Check order: ITEM_NOT_ACTIVE → INVALID_QUANTITY (delta not finite or 0) →
 * VALIDATION_FAILED (reason too long) → INVALID_QUANTITY (result not finite) →
 * INSUFFICIENT_QUANTITY (result < 0; details.requested = -delta).
 *
 * `movement.delta` is the given `delta`; `after` is `item.quantity + delta`
 * (no rounding, so `after - before` may differ from `delta` by floating-point error).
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
 * Sets the quantity to an absolute value. cause "adjust", delta = quantity − before.
 *
 * Check order: ITEM_NOT_ACTIVE → INVALID_QUANTITY (not finite or < 0) →
 * VALIDATION_FAILED (reason) → NO_CHANGE (same as current).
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
 * Removes `amount` from the quantity. cause "consume", delta = −amount.
 *
 * Check order: ITEM_NOT_ACTIVE → INVALID_QUANTITY (not finite or ≤ 0) →
 * VALIDATION_FAILED (reason) → INSUFFICIENT_QUANTITY (amount > quantity).
 * Consuming exactly the whole quantity is allowed (result 0).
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
 * Adds `amount` to the quantity. cause "restock", delta = amount.
 *
 * Check order: ITEM_NOT_ACTIVE → INVALID_QUANTITY (not finite or ≤ 0) →
 * VALIDATION_FAILED (reason) → INVALID_QUANTITY (result not finite).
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
 * Moves the item to `to`, or removes its location when `to` is null.
 *
 * Check order: ITEM_NOT_ACTIVE (status "disposed" or "lent") → VALIDATION_FAILED (reason) →
 * NO_CHANGE (same location, including both absent). The "moved" event omits `from`/`to` when absent.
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
 * Changes the status along {@link ALLOWED_TRANSITIONS}.
 *
 * Check order: NO_CHANGE (to === from) → INVALID_TRANSITION (to or from "lent"; use
 * lendItem/returnItem) → INVALID_TRANSITION (!canTransition) → VALIDATION_FAILED (reason).
 * Quantity and location are unchanged.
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

/** `changeStatus(item, { to: "disposed", reason }, ctx)`. Quantity is unchanged. */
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
 * Lends an active item: creates a Loan and sets the item to "lent".
 *
 * Check order: INVALID_TRANSITION (status not "active") → VALIDATION_FAILED (borrower/dueAt/notes
 * checked against LoanSchema's fields, then reason) — all before any clock/id call. The built loan is
 * then validated by the full LoanSchema (VALIDATION_FAILED, e.g. if the injected clock/ids produce
 * invalid values). The stored borrower is the trimmed value produced by the schema.
 *
 * The loan id is generated before the movement id. lentAt = updatedAt = movement.at = now.
 * `dueAt` is not compared with lentAt (a past due date is accepted).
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
 * Returns a lent item: closes the loan (returnedAt = now) and sets the item to "active".
 *
 * Check order: INVALID_TRANSITION (item not "lent") → LOAN_MISMATCH (loan.itemId !== item.id, or
 * loan already returned) → VALIDATION_FAILED (reason).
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
