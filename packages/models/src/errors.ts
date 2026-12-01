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

export interface DomainError {
  readonly code: DomainErrorCode;
  readonly message: string;
  readonly details?: Readonly<Record<string, unknown>>;
}

/** Builds a DomainError. The `details` key is omitted when `details` is undefined. */
export function domainError(
  code: DomainErrorCode,
  message: string,
  details?: Readonly<Record<string, unknown>>,
): DomainError {
  return details === undefined ? { code, message } : { code, message, details };
}
