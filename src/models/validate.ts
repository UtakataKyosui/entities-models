import { z } from "zod";
import { domainError } from "./errors.js";
import { err, ok, type Result } from "./result.js";

// Lives in its own module so that entity factories can use it without an import cycle through
// `parse.ts`. Re-exported publicly from `parse.ts`.

type ValidationFailure = Parameters<typeof z.prettifyError>[0];
type ValidationResult<T> =
  | { readonly value: T; readonly issues?: undefined }
  | ValidationFailure;

/** The validation portion of Standard Schema v1. */
interface StandardSchema<T> {
  readonly "~standard": {
    readonly version: 1;
    readonly vendor: string;
    readonly validate: (
      input: unknown,
    ) => ValidationResult<T> | Promise<ValidationResult<T>>;
  };
}

function validationFailed(failure: ValidationFailure): Result<never> {
  return err(
    domainError("VALIDATION_FAILED", z.prettifyError(failure), {
      issues: failure.issues,
    }),
  );
}

/**
 * Validates `input` synchronously against a Zod or Standard Schema v1 schema (e.g. Valibot).
 *
 * @remarks
 * On success returns the schema's output, including transformations. Validation failures return
 * `VALIDATION_FAILED` with the validator's issues in `details.issues`. For Zod schemas these are
 * the original `safeParse` issues. Use {@link parseWithAsync} for async schemas.
 *
 * @param schema - A synchronous Zod or Standard Schema v1 schema.
 * @param input - Untrusted data.
 * @returns `ok(parsed)` or `err(VALIDATION_FAILED)`.
 *
 * @example
 * ```ts
 * const r = parseWith(ItemIdSchema, "item-1");
 * if (r.ok) {
 *   const id: ItemId = r.value;
 * }
 * ```
 */
export function parseWith<S extends z.ZodType>(
  schema: S,
  input: unknown,
): Result<z.infer<S>>;
export function parseWith<T>(
  schema: StandardSchema<T>,
  input: unknown,
): Result<T>;
export function parseWith(
  schema: z.ZodType | StandardSchema<unknown>,
  input: unknown,
): Result<unknown> {
  if (schema instanceof z.ZodType) {
    const r = schema.safeParse(input);
    return r.success ? ok(r.data) : validationFailed(r.error);
  }

  const r = schema["~standard"].validate(input);
  if ("then" in r) {
    // The validator has started running. Handle rejections even though this API cannot await it.
    void Promise.resolve(r).catch(() => undefined);
    return err(
      domainError("VALIDATION_FAILED", "Async schemas require parseWithAsync"),
    );
  }
  return r.issues === undefined ? ok(r.value) : validationFailed(r);
}

/**
 * Validates `input` against a synchronous or asynchronous Zod or Standard Schema v1 schema.
 * Resolves to the same {@link Result} as {@link parseWith}. Exceptions thrown by custom
 * validators or transformations reject the promise.
 */
export function parseWithAsync<S extends z.ZodType>(
  schema: S,
  input: unknown,
): Promise<Result<z.infer<S>>>;
export function parseWithAsync<T>(
  schema: StandardSchema<T>,
  input: unknown,
): Promise<Result<T>>;
export async function parseWithAsync(
  schema: z.ZodType | StandardSchema<unknown>,
  input: unknown,
): Promise<Result<unknown>> {
  if (schema instanceof z.ZodType) {
    const r = await schema.safeParseAsync(input);
    return r.success ? ok(r.data) : validationFailed(r.error);
  }

  const r = await schema["~standard"].validate(input);
  return r.issues === undefined ? ok(r.value) : validationFailed(r);
}

/**
 * Internal: returns a shallow copy of `input` without the keys whose value is `undefined`.
 *
 * @remarks
 * Factories use it so that an explicit `undefined` means "absent" (falls back to the default), the same
 * rule as `updateItem`, where an `undefined` patch value means "keep". Not re-exported from index.
 */
export function dropUndefined(input: object): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(input).filter(([, value]) => value !== undefined),
  );
}
