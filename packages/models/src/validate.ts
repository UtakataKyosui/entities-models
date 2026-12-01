import { z } from "zod";
import { domainError } from "./errors.js";
import { err, ok, type Result } from "./result.js";

/**
 * Validates `input` with `schema` (safeParse). On failure returns
 * `VALIDATION_FAILED` with `z.prettifyError` as the message and the zod issues in `details.issues`.
 *
 * Lives in its own module so that entity factories can use it without an import cycle
 * through `parse.ts`. Re-exported publicly from `parse.ts`.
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
