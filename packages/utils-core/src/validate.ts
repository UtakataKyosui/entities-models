import { z } from "zod";
import { domainError } from "./errors.js";
import { err, ok, type Result } from "./result.js";

/**
 * Validates `input` against any zod schema and returns a {@link Result} instead of throwing.
 *
 * @remarks
 * Uses `schema.safeParse`. On success the value is the schema's output (for entity schemas: unknown
 * keys stripped, names trimmed, object frozen). On failure returns `VALIDATION_FAILED` with
 * `z.prettifyError` text as `message` and the zod issues in `details.issues`. No side effects.
 * Prefer domain-specific parser wrappers when they exist.
 *
 * @param schema - Any zod schema.
 * @param input - Untrusted data.
 * @returns `ok(parsed)` or `err(VALIDATION_FAILED)`.
 *
 * @example
 * ```ts
 * const r = parseWith(z.string().min(1), "record-1");
 * if (r.ok) {
 *   const id: string = r.value;
 * }
 * ```
 */
export function parseWith<S extends z.ZodType>(
  schema: S,
  input: unknown,
): Result<z.infer<S>> {
  const r = schema.safeParse(input);
  if (r.success) return ok(r.data);
  return err(
    domainError("VALIDATION_FAILED", z.prettifyError(r.error), {
      issues: r.error.issues,
    }),
  );
}

/**
 * Returns a shallow copy of `input` without the keys whose value is `undefined`.
 *
 * @remarks
 * Factories use it so that an explicit `undefined` means "absent" (falls back to the default), the same
 * rule as an update where an `undefined` patch value means "keep".
 */
export function dropUndefined(input: object): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(input).filter(([, value]) => value !== undefined),
  );
}
