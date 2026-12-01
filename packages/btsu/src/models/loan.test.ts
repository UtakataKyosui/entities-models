import { describe, expect, it } from "vitest";
import { LoanSchema } from "./loan.js";

const T = "2026-01-01T00:00:00.000Z";
const valid = { id: "l1", itemId: "i1", borrower: "Alice", lentAt: T };

describe("LoanSchema", () => {
  it("accepts an open loan and a returned loan", () => {
    expect(LoanSchema.parse(valid)).toEqual(valid);
    const full = {
      ...valid,
      dueAt: "2026-01-08T00:00:00.000Z",
      returnedAt: "2026-01-05T00:00:00.000Z",
      notes: "with case",
    };
    expect(LoanSchema.parse(full)).toEqual(full);
  });
  it("trims the borrower", () => {
    expect(LoanSchema.parse({ ...valid, borrower: " Alice " }).borrower).toBe(
      "Alice",
    );
  });
  it.each([
    ["blank borrower", { ...valid, borrower: "  " }],
    ["missing itemId", { id: "l1", borrower: "A", lentAt: T }],
    ["empty id", { ...valid, id: "" }],
    ["bad lentAt", { ...valid, lentAt: "yesterday" }],
    ["date-only dueAt", { ...valid, dueAt: "2026-01-08" }],
    ["undefined returnedAt", { ...valid, returnedAt: undefined }],
    ["long notes", { ...valid, notes: "a".repeat(2001) }],
  ])("rejects %s", (_, input) => {
    expect(LoanSchema.safeParse(input).success).toBe(false);
  });
});
