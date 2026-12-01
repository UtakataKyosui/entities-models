import { describe, expect, it } from "vitest";
import {
  asCategoryId,
  asItemId,
  asLoanId,
  asLocationId,
  asMovementId,
  asTagId,
  CategoryIdSchema,
  ItemIdSchema,
  LoanIdSchema,
  LocationIdSchema,
  MovementIdSchema,
  TagIdSchema,
} from "./ids.js";

const schemas = {
  ItemIdSchema,
  CategoryIdSchema,
  LocationIdSchema,
  TagIdSchema,
  LoanIdSchema,
  MovementIdSchema,
};

describe("ID schemas", () => {
  for (const [name, schema] of Object.entries(schemas)) {
    it(`${name} accepts a non-empty string`, () => {
      expect(schema.parse("abc")).toBe("abc");
    });
    it(`${name} rejects empty strings and non-strings`, () => {
      expect(schema.safeParse("").success).toBe(false);
      expect(schema.safeParse(1).success).toBe(false);
      expect(schema.safeParse(undefined).success).toBe(false);
    });
  }
});

describe("as*Id casts", () => {
  it("return the same string unchanged", () => {
    for (const cast of [
      asItemId,
      asCategoryId,
      asLocationId,
      asTagId,
      asLoanId,
      asMovementId,
    ]) {
      expect(cast("x-1")).toBe("x-1");
    }
  });
});
