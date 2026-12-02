/**
 * Machine-readable error code of a {@link DomainError}. Branch on this, not on `message`.
 *
 * @remarks
 * Only `VALIDATION_FAILED` is produced by this entry point (factories and parsers). The others are
 * produced by `@utakatakyosui/btsu/core` (`SEND_FAILED` also by `@utakatakyosui/utils-effect`):
 *
 * - `VALIDATION_FAILED` — schema/parse failure; `details.issues` holds the issues reported by the validator.
 * - `NOT_FOUND` — repository or tree lookup miss.
 * - `INVALID_QUANTITY` — amount/delta not finite, ≤ 0 where > 0 is required, negative target, or overflow.
 * - `INSUFFICIENT_QUANTITY` — the operation would make quantity < 0.
 * - `INVALID_TRANSITION` — status transition not allowed (including lend/return from the wrong status).
 * - `ITEM_NOT_ACTIVE` — the operation requires a different item status (e.g. `"active"`).
 * - `LOAN_MISMATCH` — the loan belongs to another item, or is already returned.
 * - `NO_CHANGE` — the operation would not change anything (same quantity, location, status or parent).
 * - `CYCLE_DETECTED` — a tree reparent would create a cycle.
 * - `SEND_FAILED` — the injected `send` function of `persist` (`@utakatakyosui/btsu/core`) or
 *   `persistEffect` (`@utakatakyosui/utils-effect`) threw or rejected; `details.cause` holds the
 *   original thrown/rejected value. See {@link sendFailed}.
 */
export type DomainErrorCode =
  | "VALIDATION_FAILED"
  | "NOT_FOUND"
  | "INVALID_QUANTITY"
  | "INSUFFICIENT_QUANTITY"
  | "INVALID_TRANSITION"
  | "ITEM_NOT_ACTIVE"
  | "LOAN_MISMATCH"
  | "NO_CHANGE"
  | "CYCLE_DETECTED"
  | "SEND_FAILED";

/**
 * The error type carried by a failed {@link Result}.
 *
 * @remarks
 * `message` is human-readable (for `VALIDATION_FAILED` it is multi-line `z.prettifyError` text);
 * do not parse it. `details` is optional structured context whose keys depend on `code`.
 */
export interface DomainError {
  /** What went wrong; see {@link DomainErrorCode}. */
  readonly code: DomainErrorCode;
  /** Human-readable description. Not stable; do not branch on it. */
  readonly message: string;
  /** Optional structured context, e.g. `{ issues }` for `VALIDATION_FAILED`. The key is absent when there is none. */
  readonly details?: Readonly<Record<string, unknown>>;
}

/**
 * Builds a {@link DomainError}. The `details` key is omitted (not set to `undefined`) when `details` is undefined.
 *
 * @param code - The error code.
 * @param message - Human-readable description.
 * @param details - Optional structured context.
 * @returns A new DomainError.
 *
 * @example
 * ```ts
 * const r: Result<number> = err(domainError("NOT_FOUND", "item not found", { id: "item-1" }));
 * ```
 */
export function domainError(
  code: DomainErrorCode,
  message: string,
  details?: Readonly<Record<string, unknown>>,
): DomainError {
  return details === undefined ? { code, message } : { code, message, details };
}

/**
 * Builds a `SEND_FAILED` {@link DomainError} from whatever a `send` function threw or rejected with.
 *
 * @remarks
 * The original value is kept as-is in `details.cause` (compare it by identity). `message` copies
 * `cause.message` when `cause` is an `Error`, because an `Error` in `details` serializes to `{}`
 * in JSON.
 *
 * @param cause - The thrown or rejected value.
 * @returns `{ code: "SEND_FAILED", message, details: { cause } }`.
 *
 * @example
 * ```ts
 * const e = sendFailed(new Error("Network Error"));
 * e.code; // "SEND_FAILED"
 * e.message; // "send failed: Network Error"
 * ```
 */
export function sendFailed(cause: unknown): DomainError {
  const reason = cause instanceof Error ? cause.message : String(cause);
  return domainError("SEND_FAILED", `send failed: ${reason}`, { cause });
}
