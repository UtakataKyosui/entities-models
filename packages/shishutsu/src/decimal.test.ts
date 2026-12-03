import { describe, expect, it } from "vitest";
import {
  addDecimalAmounts,
  compareDecimalAmounts,
  DecimalAmountSchema,
  DecimalMoneySchema,
} from "./decimal.js";

describe("decimal amounts", () => {
  it.each([
    ["0", "0"],
    ["0.000", "0"],
    ["1.0", "1"],
    ["1.50", "1.5"],
    ["1500.50", "1500.5"],
    ["0.000001", "0.000001"],
    ["999999999999999.999999", "999999999999999.999999"],
  ])("canonicalizes %s to %s", (input, expected) => {
    const parsed = DecimalAmountSchema.parse(input);
    expect(parsed).toBe(expected);
    expect(DecimalAmountSchema.parse(parsed)).toBe(parsed);
  });

  it.each([
    "",
    "1e5",
    "-1",
    "+1",
    "01",
    "00",
    ".5",
    "1.",
    "Infinity",
    "NaN",
    "0x1f",
    " 1",
    "1.1234567",
    "1000000000000000",
  ])("rejects %j", (input) => {
    expect(DecimalAmountSchema.safeParse(input).success).toBe(false);
  });

  it("rejects non-string amounts and unknown money keys", () => {
    expect(DecimalAmountSchema.safeParse(1).success).toBe(false);
    expect(
      DecimalMoneySchema.safeParse({ amount: "1", currency: "jpy" }).success,
    ).toBe(false);
    expect(
      DecimalMoneySchema.safeParse({ amount: "1", currency: "JPY", x: 1 })
        .success,
    ).toBe(false);
    expect(
      Object.isFrozen(
        DecimalMoneySchema.parse({ amount: "1", currency: "JPY" }),
      ),
    ).toBe(true);
  });

  it("compares and adds exactly", () => {
    expect(compareDecimalAmounts("1.5", "1.50")).toBe(0);
    expect(compareDecimalAmounts("2", "10")).toBe(-1);
    expect(compareDecimalAmounts("0.3", "0.25")).toBe(1);
    expect(addDecimalAmounts("0.1", "0.2")).toBe("0.3");
    expect(
      addDecimalAmounts("999999999999999.999999", "999999999999999.999999"),
    ).toBe("1999999999999999.999998");
  });
});
