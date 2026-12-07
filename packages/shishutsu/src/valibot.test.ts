import * as v from "valibot";
import { describe, expect, expectTypeOf, it } from "vitest";
import type { z } from "zod";
import {
  AvailableFundsSchema as ZodAvailableFundsSchema,
  YearMonthSchema as ZodYearMonthSchema,
} from "./affordability.js";
import {
  AssetIdSchema as ZodAssetIdSchema,
  AssetKindSchema as ZodAssetKindSchema,
  AssetSchema as ZodAssetSchema,
} from "./asset.js";
import {
  DecimalAmountSchema as ZodDecimalAmountSchema,
  DecimalMoneySchema as ZodDecimalMoneySchema,
} from "./decimal.js";
import {
  ExpensePlanIdSchema as ZodExpensePlanIdSchema,
  ExpensePlanSchema as ZodExpensePlanSchema,
  ExpensePlanStatusSchema as ZodExpensePlanStatusSchema,
  ExpensePrioritySchema as ZodExpensePrioritySchema,
  PurchaseRecordSchema as ZodPurchaseRecordSchema,
} from "./models.js";
import {
  AssetIdSchema,
  AssetKindSchema,
  AssetSchema,
  AvailableFundsSchema,
  DecimalAmountSchema,
  DecimalMoneySchema,
  ExpensePlanIdSchema,
  ExpensePlanSchema,
  ExpensePlanStatusSchema,
  ExpensePrioritySchema,
  PurchaseRecordSchema,
  YearMonthSchema,
} from "./valibot.js";

const at = "2026-01-02T03:04:05.678Z";
const jpy = (amount: string) => ({ amount, currency: "JPY" });
const asset = {
  id: "a1",
  name: " Bank ",
  kind: "bank",
  balance: jpy("1000.50"),
  usableForPurchases: true,
  createdAt: at,
  updatedAt: at,
};
const plan = {
  id: "p1",
  title: " Laptop ",
  estimate: jpy("150000"),
  priority: "high",
  status: "planned",
  createdAt: at,
  updatedAt: at,
};
const purchase = { date: "2026-01-03", amount: jpy("140000") };

type Parity = { zod: z.ZodType; valibot: v.GenericSchema; inputs: unknown[] };

const parity: Record<string, Parity> = {
  DecimalAmount: {
    zod: ZodDecimalAmountSchema,
    valibot: DecimalAmountSchema,
    inputs: [
      "0",
      "1500.50",
      "1.0",
      "123456789012345",
      "1234567890123456",
      "0.1234567",
      "0.123456",
      "01",
      "-1",
      "1e3",
      "",
      "1.",
      1,
    ],
  },
  DecimalMoney: {
    zod: ZodDecimalMoneySchema,
    valibot: DecimalMoneySchema,
    inputs: [
      jpy("1.50"),
      { ...jpy("1"), extra: 1 },
      jpy("-1"),
      { amount: "1" },
    ],
  },
  AssetId: { zod: ZodAssetIdSchema, valibot: AssetIdSchema, inputs: ["a", ""] },
  AssetKind: {
    zod: ZodAssetKindSchema,
    valibot: AssetKindSchema,
    inputs: ["cash", "bank", "investment", "other", "x"],
  },
  Asset: {
    zod: ZodAssetSchema,
    valibot: AssetSchema,
    inputs: [
      asset,
      { ...asset, extra: 1 },
      { ...asset, monthlyContribution: jpy("10") },
      { ...asset, monthlyContribution: { amount: "10", currency: "USD" } },
      { ...asset, monthlyContribution: undefined },
      { ...asset, notes: "n".repeat(2001) },
      { ...asset, usableForPurchases: "yes" },
      { ...asset, name: "  " },
    ],
  },
  ExpensePlanId: {
    zod: ZodExpensePlanIdSchema,
    valibot: ExpensePlanIdSchema,
    inputs: ["a", ""],
  },
  ExpensePriority: {
    zod: ZodExpensePrioritySchema,
    valibot: ExpensePrioritySchema,
    inputs: ["high", "medium", "low", "urgent"],
  },
  ExpensePlanStatus: {
    zod: ZodExpensePlanStatusSchema,
    valibot: ExpensePlanStatusSchema,
    inputs: ["planned", "purchased", "cancelled", "x"],
  },
  PurchaseRecord: {
    zod: ZodPurchaseRecordSchema,
    valibot: PurchaseRecordSchema,
    inputs: [
      purchase,
      { ...purchase, extra: 1 },
      { ...purchase, date: "2026-02-30" },
    ],
  },
  ExpensePlan: {
    zod: ZodExpensePlanSchema,
    valibot: ExpensePlanSchema,
    inputs: [
      plan,
      { ...plan, extra: 1 },
      { ...plan, earliestDate: "2026-01-01", deadline: "2026-02-01" },
      { ...plan, earliestDate: "2026-02-01", deadline: "2026-01-01" },
      { ...plan, earliestDate: "2026-02-01", deadline: "2026-02-01" },
      { ...plan, status: "purchased", purchase },
      { ...plan, status: "purchased" },
      { ...plan, purchase },
      {
        ...plan,
        status: "purchased",
        purchase: { ...purchase, amount: { amount: "1", currency: "USD" } },
      },
      {
        ...plan,
        status: "purchased",
        purchase: { ...purchase, date: "2026-01-01" },
      },
      {
        ...plan,
        status: "purchased",
        purchase: { ...purchase, date: "2026-01-02" },
      },
      { ...plan, status: "cancelled" },
      { ...plan, category: " home ", notes: "n" },
      { ...plan, category: "" },
      { ...plan, category: undefined },
      { ...plan, priority: "urgent" },
      { ...plan, title: " " },
    ],
  },
  AvailableFunds: {
    zod: ZodAvailableFundsSchema,
    valibot: AvailableFundsSchema,
    inputs: [
      { currency: "JPY", balance: "10.50", monthlySavings: "1" },
      { currency: "JPY", balance: "-1", monthlySavings: "1" },
      { currency: "jpy", balance: "1", monthlySavings: "1" },
      { currency: "JPY", balance: "1", monthlySavings: "1", extra: 1 },
    ],
  },
  YearMonth: {
    zod: ZodYearMonthSchema,
    valibot: YearMonthSchema,
    inputs: ["2026-04", "2026-00", "2026-13", "2026-4", "202604", 1],
  },
};

describe.each(Object.entries(parity))("%s parity with Zod", (_, c) => {
  it.each(c.inputs.map((input) => [input]))(
    "accepts and rejects like Zod: %j",
    (input) => {
      const expected = c.zod.safeParse(input);
      const actual = v.safeParse(c.valibot, input);
      expect(actual.success).toBe(expected.success);
      if (expected.success && actual.success) {
        expect(actual.output).toEqual(expected.data);
        expect(Object.isFrozen(actual.output)).toBe(
          Object.isFrozen(expected.data),
        );
      }
    },
  );
});

describe("issue paths", () => {
  const path = (schema: v.GenericSchema, input: unknown) => {
    const result = v.safeParse(schema, input);
    return result.issues?.map((issue) =>
      issue.path?.map((p) => p.key).join("."),
    );
  };

  it("points at the offending field like the Zod schema", () => {
    const cases: [unknown, string][] = [
      [
        { ...plan, earliestDate: "2026-02-01", deadline: "2026-01-01" },
        "deadline",
      ],
      [{ ...plan, status: "purchased" }, "purchase"],
      [
        {
          ...plan,
          status: "purchased",
          purchase: { ...purchase, amount: { amount: "1", currency: "USD" } },
        },
        "purchase.amount.currency",
      ],
      [
        {
          ...plan,
          status: "purchased",
          purchase: { ...purchase, date: "2026-01-01" },
        },
        "purchase.date",
      ],
    ];
    for (const [input, expected] of cases) {
      expect(path(ExpensePlanSchema, input)).toEqual([expected]);
      const zodIssue = ZodExpensePlanSchema.safeParse(input).error?.issues.map(
        (i) => i.path.join("."),
      );
      expect(zodIssue).toEqual([expected]);
    }
  });
});

describe("types", () => {
  it("match the Zod-derived types", () => {
    expectTypeOf<v.InferOutput<typeof DecimalAmountSchema>>().toEqualTypeOf<
      z.infer<typeof ZodDecimalAmountSchema>
    >();
    expectTypeOf<v.InferOutput<typeof DecimalMoneySchema>>().toEqualTypeOf<
      z.infer<typeof ZodDecimalMoneySchema>
    >();
    expectTypeOf<v.InferOutput<typeof AssetSchema>>().toEqualTypeOf<
      z.infer<typeof ZodAssetSchema>
    >();
    expectTypeOf<v.InferOutput<typeof PurchaseRecordSchema>>().toEqualTypeOf<
      z.infer<typeof ZodPurchaseRecordSchema>
    >();
    expectTypeOf<v.InferOutput<typeof ExpensePlanSchema>>().toEqualTypeOf<
      z.infer<typeof ZodExpensePlanSchema>
    >();
    expectTypeOf<v.InferOutput<typeof AvailableFundsSchema>>().toEqualTypeOf<
      z.infer<typeof ZodAvailableFundsSchema>
    >();
  });
});
