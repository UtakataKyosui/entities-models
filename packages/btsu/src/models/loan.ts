import { TimestampSchema } from "@utakatakyosui/utils-core";
import { z } from "zod";
import { FreeTextSchema, NameSchema } from "./common.js";
import { ItemIdSchema, LoanIdSchema } from "./ids.js";

/**
 * Schema for {@link Loan}. Unknown keys stripped, `borrower` trimmed, output frozen; explicit `undefined`
 * in an optional field is rejected. Prefer {@link parseLoan} (returns a {@link Result}) over `.parse` (throws).
 */
export const LoanSchema = z
  .object({
    id: LoanIdSchema,
    itemId: ItemIdSchema,
    /** Free-text name. */
    borrower: NameSchema,
    lentAt: TimestampSchema,
    dueAt: TimestampSchema.exactOptional(),
    /** Absent = still lent. */
    returnedAt: TimestampSchema.exactOptional(),
    notes: FreeTextSchema.exactOptional(),
  })
  .readonly();
/**
 * One lending of an item to someone. Created by core `lendItem` and closed by core `returnItem`;
 * this entry point has no factory for it.
 *
 * @remarks
 * An item has at most one open loan (one without `returnedAt`) and is in status `"lent"` while it is open.
 * That invariant is maintained by the core operations, not by the schema.
 *
 * - `id` — {@link LoanId}.
 * - `itemId` — the lent {@link Item}.
 * - `borrower` — free-text person name, trimmed, 1..200 chars (not a user ID).
 * - `lentAt` — {@link Timestamp} of lending.
 * - `dueAt?` — {@link Timestamp} the item should be back by. Not checked to be after `lentAt`.
 * - `returnedAt?` — {@link Timestamp} of return; absent = still lent (open loan).
 * - `notes?` — free text, ≤ 2000 chars.
 */
export type Loan = z.infer<typeof LoanSchema>;
