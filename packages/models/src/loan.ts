import { z } from "zod";
import { FreeTextSchema, NameSchema, TimestampSchema } from "./common.js";
import { ItemIdSchema, LoanIdSchema } from "./ids.js";

/** One record per lending. An item has at most one open loan (one without returnedAt). */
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
export type Loan = z.infer<typeof LoanSchema>;
