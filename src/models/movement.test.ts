import { describe, expect, it } from "vitest";
import {
  MovedSchema,
  QuantityChangedSchema,
  StatusChangedSchema,
  StockMovementSchema,
} from "./movement.js";

const T = "2026-01-01T00:00:00.000Z";
const base = { id: "m1", itemId: "i1", at: T };
const quantity = {
  ...base,
  type: "quantity_changed",
  cause: "consume",
  before: 3,
  after: 2.5,
  delta: -0.5,
};
const moved = { ...base, type: "moved", from: "loc1", to: "loc2" };
const status = {
  ...base,
  type: "status_changed",
  from: "active",
  to: "lent",
  loanId: "l1",
  reason: "lent to Alice",
};

describe("StockMovementSchema", () => {
  it.each([
    ["quantity_changed", quantity],
    ["moved", moved],
    ["moved without from/to", { ...base, type: "moved" }],
    ["status_changed", status],
  ])("accepts %s", (_, input) => {
    expect(StockMovementSchema.parse(input)).toEqual(input);
  });
  it("variant schemas accept their own variant", () => {
    expect(QuantityChangedSchema.safeParse(quantity).success).toBe(true);
    expect(MovedSchema.safeParse(moved).success).toBe(true);
    expect(StatusChangedSchema.safeParse(status).success).toBe(true);
    expect(MovedSchema.safeParse(status).success).toBe(false);
  });
  it.each([
    ["unknown type", { ...base, type: "teleported" }],
    ["unknown cause", { ...quantity, cause: "stolen" }],
    ["missing delta", { ...quantity, delta: undefined }],
    ["non-finite after", { ...quantity, after: Number.NaN }],
    ["bad status", { ...status, to: "gone" }],
    ["empty location", { ...moved, to: "" }],
    ["undefined from", { ...moved, from: undefined }],
    ["bad at", { ...moved, at: "now" }],
    ["long reason", { ...moved, reason: "a".repeat(2001) }],
  ])("rejects %s", (_, input) => {
    expect(StockMovementSchema.safeParse(input).success).toBe(false);
  });
});
