import * as v from "valibot";
import { describe, expect, expectTypeOf, it } from "vitest";
import type { z } from "zod";
import {
  DisposalReasonSchema as ZodDisposalReasonSchema,
  DisposalRecordSchema as ZodDisposalRecordSchema,
  GarmentIdSchema as ZodGarmentIdSchema,
  GarmentSchema as ZodGarmentSchema,
} from "./garment.js";
import {
  DisposalReasonSchema,
  DisposalRecordSchema,
  GarmentIdSchema,
  GarmentSchema,
} from "./valibot.js";

const at = "2026-01-02T03:04:05.678Z";
const garment = {
  id: "g1",
  name: " Shirt ",
  category: "tops",
  createdAt: at,
  updatedAt: at,
};
const disposal = { reason: "sold", date: "2026-01-02" };

type Parity = { zod: z.ZodType; valibot: v.GenericSchema; inputs: unknown[] };

const parity: Record<string, Parity> = {
  GarmentId: {
    zod: ZodGarmentIdSchema,
    valibot: GarmentIdSchema,
    inputs: ["g", "", 1],
  },
  DisposalReason: {
    zod: ZodDisposalReasonSchema,
    valibot: DisposalReasonSchema,
    inputs: ["given", "sold", "discarded", "other", "lost", 1],
  },
  DisposalRecord: {
    zod: ZodDisposalRecordSchema,
    valibot: DisposalRecordSchema,
    inputs: [
      disposal,
      { ...disposal, extra: 1 },
      { ...disposal, date: "2026-02-30" },
      { ...disposal, reason: "x" },
      { reason: "sold" },
    ],
  },
  Garment: {
    zod: ZodGarmentSchema,
    valibot: GarmentSchema,
    inputs: [
      garment,
      { ...garment, extra: 1 },
      {
        ...garment,
        brand: " Acme ",
        size: "M",
        color: "red",
        material: "cotton",
      },
      { ...garment, brand: "" },
      { ...garment, brand: undefined },
      { ...garment, name: "  " },
      { ...garment, category: "x".repeat(201) },
      { ...garment, notes: "n".repeat(2001) },
      { ...garment, notes: "n".repeat(2000) },
      { ...garment, disposal },
      { ...garment, disposal: { ...disposal, extra: 1 } },
      { ...garment, createdAt: "2026-01-02" },
      { name: "x" },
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
      }
    },
  );
});

describe("types", () => {
  it("match the Zod-derived types", () => {
    expectTypeOf<v.InferOutput<typeof GarmentIdSchema>>().toEqualTypeOf<
      z.infer<typeof ZodGarmentIdSchema>
    >();
    expectTypeOf<v.InferOutput<typeof DisposalRecordSchema>>().toEqualTypeOf<
      z.infer<typeof ZodDisposalRecordSchema>
    >();
    expectTypeOf<v.InferOutput<typeof GarmentSchema>>().toEqualTypeOf<
      z.infer<typeof ZodGarmentSchema>
    >();
  });
});
