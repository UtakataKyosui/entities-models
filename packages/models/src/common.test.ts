import { describe, expect, it } from "vitest";
import {
  AttributesSchema,
  CurrencyCodeSchema,
  IsoDateSchema,
  MoneySchema,
  TimestampSchema,
} from "./common.js";

describe("TimestampSchema", () => {
  it("accepts toISOString() output", () => {
    const s = new Date(Date.UTC(2026, 0, 2, 3, 4, 5, 678)).toISOString();
    expect(TimestampSchema.parse(s)).toBe("2026-01-02T03:04:05.678Z");
  });
  it.each([
    "2026-01-02T03:04:05Z",
    "2026-01-02T03:04:05.6Z",
    "2026-01-02T03:04:05.678+09:00",
    "2026-01-02",
    "not a date",
    "",
  ])("rejects %s", (s) => {
    expect(TimestampSchema.safeParse(s).success).toBe(false);
  });
});

describe("IsoDateSchema", () => {
  it("accepts YYYY-MM-DD", () => {
    expect(IsoDateSchema.parse("2026-02-28")).toBe("2026-02-28");
  });
  it.each(["2026-2-28", "2026-13-01", "2026-01-02T00:00:00.000Z", "x"])(
    "rejects %s",
    (s) => {
      expect(IsoDateSchema.safeParse(s).success).toBe(false);
    },
  );
});

describe("CurrencyCodeSchema", () => {
  it("accepts three upper-case letters", () => {
    expect(CurrencyCodeSchema.parse("JPY")).toBe("JPY");
  });
  it.each(["jpy", "JP", "JPYY", "J1Y"])("rejects %s", (s) => {
    expect(CurrencyCodeSchema.safeParse(s).success).toBe(false);
  });
});

describe("MoneySchema", () => {
  it("accepts non-negative integer minor units", () => {
    expect(MoneySchema.parse({ amount: 1500, currency: "JPY" })).toEqual({
      amount: 1500,
      currency: "JPY",
    });
    expect(MoneySchema.safeParse({ amount: 0, currency: "USD" }).success).toBe(
      true,
    );
  });
  it.each([
    { amount: -1, currency: "JPY" },
    { amount: 12.34, currency: "USD" },
    { amount: Number.POSITIVE_INFINITY, currency: "USD" },
    { amount: 1, currency: "usd" },
    { amount: 1 },
  ])("rejects %o", (m) => {
    expect(MoneySchema.safeParse(m).success).toBe(false);
  });
});

describe("AttributesSchema", () => {
  it("accepts string/number/boolean/null values", () => {
    const a = { color: "red", size: 3, sealed: true, memo: null };
    expect(AttributesSchema.parse(a)).toEqual(a);
  });
  it("rejects nested objects, arrays and undefined", () => {
    expect(AttributesSchema.safeParse({ a: { b: 1 } }).success).toBe(false);
    expect(AttributesSchema.safeParse({ a: [1] }).success).toBe(false);
    expect(AttributesSchema.safeParse({ a: undefined }).success).toBe(false);
  });
});
