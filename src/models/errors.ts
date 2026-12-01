/**
 * Machine-readable error code of a {@link DomainError}. Branch on this, not on `message`.
 *
 * @remarks
 * Only `VALIDATION_FAILED` is produced by this entry point (factories and parsers). The others are
 * produced by `entities-models/core`:
 *
 * - `VALIDATION_FAILED` — schema/parse failure; `details.issues` holds the zod issues.
 * - `NOT_FOUND` — repository or tree lookup miss.
 * - `INVALID_QUANTITY` — amount/delta not finite, ≤ 0 where > 0 is required, negative target, or overflow.
 * - `INSUFFICIENT_QUANTITY` — the operation would make quantity < 0.
 * - `INVALID_TRANSITION` — status transition not allowed (including lend/return from the wrong status).
 * - `ITEM_NOT_ACTIVE` — the operation requires a different item status (e.g. `"active"`).
 * - `LOAN_MISMATCH` — the loan belongs to another item, or is already returned.
 * - `NO_CHANGE` — the operation would not change anything (same quantity, location, status or parent).
 * - `CYCLE_DETECTED` — a tree reparent would create a cycle.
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
  | "CYCLE_DETECTED";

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
