import * as v from "valibot";
import { describe, expect, expectTypeOf, it } from "vitest";
import type { z } from "zod";
import { CategorySchema as ZodCategorySchema } from "./models/category.js";
import {
  CategoryIdSchema as ZodCategoryIdSchema,
  ItemIdSchema as ZodItemIdSchema,
  LoanIdSchema as ZodLoanIdSchema,
  LocationIdSchema as ZodLocationIdSchema,
  MovementIdSchema as ZodMovementIdSchema,
  TagIdSchema as ZodTagIdSchema,
} from "./models/ids.js";
import {
  ItemSchema as ZodItemSchema,
  ItemStatusSchema as ZodItemStatusSchema,
  PurchaseInfoSchema as ZodPurchaseInfoSchema,
} from "./models/item.js";
import { LoanSchema as ZodLoanSchema } from "./models/loan.js";
import { LocationSchema as ZodLocationSchema } from "./models/location.js";
import {
  MovedSchema as ZodMovedSchema,
  QuantityChangedSchema as ZodQuantityChangedSchema,
  StatusChangedSchema as ZodStatusChangedSchema,
  StockMovementSchema as ZodStockMovementSchema,
} from "./models/movement.js";
import { TagSchema as ZodTagSchema } from "./models/tag.js";
import {
  CategoryIdSchema,
  CategorySchema,
  ItemIdSchema,
  ItemSchema,
  ItemStatusSchema,
  LoanIdSchema,
  LoanSchema,
  LocationIdSchema,
  LocationSchema,
  MovedSchema,
  MovementIdSchema,
  PurchaseInfoSchema,
  QuantityChangedSchema,
  StatusChangedSchema,
  StockMovementSchema,
  TagIdSchema,
  TagSchema,
} from "./valibot.js";

const at = "2026-01-02T03:04:05.678Z";
const base = { id: "x-1", createdAt: at, updatedAt: at };
const withKey = (o: object, k: string, value: unknown) => ({
  ...o,
  [k]: value,
});
const without = (o: Record<string, unknown>, k: string) => {
  const { [k]: _omitted, ...rest } = o;
  return rest;
};

const item = {
  ...base,
  name: "  Drill  ",
  tagIds: ["t1", "t2"],
  quantity: 2.5,
  status: "active",
};
const tag = { ...base, name: " fragile ", color: "#ff8800" };
const named = { ...base, name: " Garage " };
const loan = {
  id: "l1",
  itemId: "i1",
  borrower: " Aya ",
  lentAt: at,
};
const moveBase = { id: "m1", itemId: "i1", at };

type Parity = { zod: z.ZodType; valibot: v.GenericSchema; inputs: unknown[] };

const parity: Record<string, Parity> = {
  ItemId: {
    zod: ZodItemIdSchema,
    valibot: ItemIdSchema,
    inputs: ["a", "", 1, null],
  },
  CategoryId: {
    zod: ZodCategoryIdSchema,
    valibot: CategoryIdSchema,
    inputs: ["a", ""],
  },
  LocationId: {
    zod: ZodLocationIdSchema,
    valibot: LocationIdSchema,
    inputs: ["a", ""],
  },
  TagId: { zod: ZodTagIdSchema, valibot: TagIdSchema, inputs: ["a", ""] },
  LoanId: { zod: ZodLoanIdSchema, valibot: LoanIdSchema, inputs: ["a", ""] },
  MovementId: {
    zod: ZodMovementIdSchema,
    valibot: MovementIdSchema,
    inputs: ["a", ""],
  },
  ItemStatus: {
    zod: ZodItemStatusSchema,
    valibot: ItemStatusSchema,
    inputs: ["active", "lent", "lost", "disposed", "archived", "x", 1],
  },
  PurchaseInfo: {
    zod: ZodPurchaseInfoSchema,
    valibot: PurchaseInfoSchema,
    inputs: [
      {},
      { date: "2026-01-02", price: { amount: 100, currency: "JPY" } },
      { store: "  Shop " },
      { store: "" },
      { date: "2026-02-30" },
      { date: undefined },
      { price: { amount: 1.5, currency: "JPY" } },
    ],
  },
  Item: {
    zod: ZodItemSchema,
    valibot: ItemSchema,
    inputs: [
      item,
      { ...item, extra: 1 },
      { ...item, tagIds: ["t1", "t1"] },
      { ...item, tagIds: [] },
      { ...item, name: "   " },
      { ...item, name: "x".repeat(201) },
      { ...item, quantity: -1 },
      { ...item, quantity: Number.NaN },
      { ...item, quantity: Number.POSITIVE_INFINITY },
      { ...item, quantity: 0 },
      { ...item, status: "gone" },
      { ...item, unit: "" },
      { ...item, unit: "x".repeat(21) },
      { ...item, unit: " pcs " },
      { ...item, minQuantity: 1 },
      { ...item, minQuantity: -1 },
      { ...item, description: "d".repeat(2001) },
      { ...item, description: undefined },
      withKey(item, "categoryId", "c1"),
      withKey(item, "locationId", ""),
      withKey(item, "expiresAt", "2026-02-30"),
      withKey(item, "expiresAt", "2026-02-28"),
      withKey(item, "attributes", { a: 1, b: null, c: "x", d: false }),
      withKey(item, "attributes", { a: { n: 1 } }),
      withKey(item, "purchase", {
        store: " S ",
        price: { amount: 1, currency: "JPY" },
      }),
      without(item, "tagIds"),
      without(item, "id"),
      { ...item, createdAt: "2026-01-02T03:04:05Z" },
      "x",
      null,
    ],
  },
  Category: {
    zod: ZodCategorySchema,
    valibot: CategorySchema,
    inputs: [
      named,
      { ...named, parentId: "p" },
      { ...named, parentId: "" },
      { ...named, parentId: undefined },
      { ...named, name: "" },
      { ...named, description: "d".repeat(2001) },
      { ...named, extra: 1 },
    ],
  },
  Location: {
    zod: ZodLocationSchema,
    valibot: LocationSchema,
    inputs: [
      named,
      { ...named, parentId: "p" },
      { ...named, parentId: "" },
      { ...named, name: "x".repeat(201) },
    ],
  },
  Tag: {
    zod: ZodTagSchema,
    valibot: TagSchema,
    inputs: [
      tag,
      without(tag, "color"),
      { ...tag, color: "#fff" },
      { ...tag, color: "red" },
      { ...tag, color: "#FF8800" },
      { ...tag, color: undefined },
      { ...tag, name: "x".repeat(51) },
      { ...tag, name: "  " },
      { ...tag, extra: 1 },
    ],
  },
  Loan: {
    zod: ZodLoanSchema,
    valibot: LoanSchema,
    inputs: [
      loan,
      { ...loan, dueAt: at, returnedAt: at, notes: "n" },
      { ...loan, borrower: " " },
      { ...loan, dueAt: "nope" },
      { ...loan, returnedAt: undefined },
      { ...loan, notes: "n".repeat(2001) },
    ],
  },
  QuantityChanged: {
    zod: ZodQuantityChangedSchema,
    valibot: QuantityChangedSchema,
    inputs: [
      {
        ...moveBase,
        type: "quantity_changed",
        cause: "adjust",
        before: 1,
        after: 2,
        delta: 1,
      },
      {
        ...moveBase,
        type: "quantity_changed",
        cause: "bad",
        before: 1,
        after: 2,
        delta: 1,
      },
      {
        ...moveBase,
        type: "quantity_changed",
        cause: "adjust",
        before: Number.NaN,
        after: 2,
        delta: 1,
      },
      {
        ...moveBase,
        type: "quantity_changed",
        cause: "adjust",
        before: 1,
        after: 2,
        delta: Number.POSITIVE_INFINITY,
      },
      { ...moveBase, type: "moved" },
    ],
  },
  Moved: {
    zod: ZodMovedSchema,
    valibot: MovedSchema,
    inputs: [
      { ...moveBase, type: "moved" },
      { ...moveBase, type: "moved", from: "a", to: "b", reason: "r" },
      { ...moveBase, type: "moved", from: "" },
      { ...moveBase, type: "moved", from: undefined },
    ],
  },
  StatusChanged: {
    zod: ZodStatusChangedSchema,
    valibot: StatusChangedSchema,
    inputs: [
      {
        ...moveBase,
        type: "status_changed",
        from: "active",
        to: "lent",
        loanId: "l1",
      },
      { ...moveBase, type: "status_changed", from: "active", to: "gone" },
      {
        ...moveBase,
        type: "status_changed",
        from: "active",
        to: "lent",
        loanId: undefined,
      },
    ],
  },
  StockMovement: {
    zod: ZodStockMovementSchema,
    valibot: StockMovementSchema,
    inputs: [
      {
        ...moveBase,
        type: "quantity_changed",
        cause: "restock",
        before: 1,
        after: 2,
        delta: 1,
      },
      { ...moveBase, type: "moved", to: "b" },
      { ...moveBase, type: "status_changed", from: "lent", to: "active" },
      { ...moveBase, type: "unknown" },
      { ...moveBase },
      "x",
      null,
    ],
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
        if (typeof expected.data === "object" && expected.data !== null) {
          for (const [key, value] of Object.entries(expected.data)) {
            if (typeof value === "object" && value !== null) {
              expect(
                Object.isFrozen(
                  (actual.output as Record<string, unknown>)[key],
                ),
              ).toBe(Object.isFrozen(value));
            }
          }
        }
      }
    },
  );
});

describe("types", () => {
  it("match the Zod-derived types", () => {
    expectTypeOf<v.InferOutput<typeof ItemIdSchema>>().toEqualTypeOf<
      z.infer<typeof ZodItemIdSchema>
    >();
    expectTypeOf<v.InferOutput<typeof ItemStatusSchema>>().toEqualTypeOf<
      z.infer<typeof ZodItemStatusSchema>
    >();
    expectTypeOf<v.InferOutput<typeof PurchaseInfoSchema>>().toEqualTypeOf<
      z.infer<typeof ZodPurchaseInfoSchema>
    >();
    expectTypeOf<v.InferOutput<typeof ItemSchema>>().toEqualTypeOf<
      z.infer<typeof ZodItemSchema>
    >();
    expectTypeOf<v.InferOutput<typeof CategorySchema>>().toEqualTypeOf<
      z.infer<typeof ZodCategorySchema>
    >();
    expectTypeOf<v.InferOutput<typeof LocationSchema>>().toEqualTypeOf<
      z.infer<typeof ZodLocationSchema>
    >();
    expectTypeOf<v.InferOutput<typeof TagSchema>>().toEqualTypeOf<
      z.infer<typeof ZodTagSchema>
    >();
    expectTypeOf<v.InferOutput<typeof LoanSchema>>().toEqualTypeOf<
      z.infer<typeof ZodLoanSchema>
    >();
    expectTypeOf<v.InferOutput<typeof StockMovementSchema>>().toEqualTypeOf<
      z.infer<typeof ZodStockMovementSchema>
    >();
  });
});
