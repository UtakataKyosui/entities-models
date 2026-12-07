import * as v from "valibot";
import { describe, expect, expectTypeOf, it } from "vitest";
import type { z } from "zod";
import {
  AttributesSchema as ZodAttributesSchema,
  CurrencyCodeSchema as ZodCurrencyCodeSchema,
  IsoDateSchema as ZodIsoDateSchema,
  MoneySchema as ZodMoneySchema,
  TimestampSchema as ZodTimestampSchema,
} from "./common.js";
import {
  AttributesSchema,
  CurrencyCodeSchema,
  frozen,
  IsoDateSchema,
  MoneySchema,
  TimestampSchema,
} from "./valibot.js";
import { parseWith } from "./validate.js";

type Parity = { zod: z.ZodType; valibot: v.GenericSchema; inputs: unknown[] };

const parity: Record<string, Parity> = {
  Timestamp: {
    zod: ZodTimestampSchema,
    valibot: TimestampSchema,
    inputs: [
      "2026-01-02T03:04:05.678Z",
      "0000-01-01T00:00:00.000Z",
      "2026-01-02T03:04:05Z",
      "2026-01-02T03:04:05.6Z",
      "2026-01-02T03:04:05.678912Z",
      "2026-01-02T03:04:05.678+09:00",
      "2026-02-30T03:04:05.678Z",
      "2026-01-02T24:00:00.000Z",
      "2026-01-02",
      "",
      42,
      null,
    ],
  },
  IsoDate: {
    zod: ZodIsoDateSchema,
    valibot: IsoDateSchema,
    inputs: [
      "2026-02-28",
      "2024-02-29",
      "0000-01-01",
      "2026-02-29",
      "2026-02-30",
      "2026-13-01",
      "2026-2-28",
      "2026-01-02T00:00:00.000Z",
      "x",
      20260102,
    ],
  },
  CurrencyCode: {
    zod: ZodCurrencyCodeSchema,
    valibot: CurrencyCodeSchema,
    inputs: ["JPY", "USD", "jpy", "JP", "JPYY", "", 1],
  },
  Money: {
    zod: ZodMoneySchema,
    valibot: MoneySchema,
    inputs: [
      { amount: 0, currency: "JPY" },
      { amount: 1234, currency: "USD" },
      { amount: 1234, currency: "USD", extra: true },
      { amount: -1, currency: "JPY" },
      { amount: 1.5, currency: "JPY" },
      { amount: Number.NaN, currency: "JPY" },
      { amount: Number.POSITIVE_INFINITY, currency: "JPY" },
      { amount: 2 ** 53, currency: "JPY" },
      { amount: 1 },
      { currency: "JPY" },
      "x",
      null,
    ],
  },
  Attributes: {
    zod: ZodAttributesSchema,
    valibot: AttributesSchema,
    inputs: [
      {},
      { color: "red", size: 42, waterproof: true, note: null },
      { nested: { a: 1 } },
      { list: [1] },
      { n: Number.NaN },
      { n: Number.POSITIVE_INFINITY },
      { u: undefined },
      [],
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
      }
    },
  );
});

describe("types", () => {
  it("match the Zod-derived types", () => {
    expectTypeOf<v.InferOutput<typeof MoneySchema>>().toEqualTypeOf<
      z.infer<typeof ZodMoneySchema>
    >();
    expectTypeOf<v.InferOutput<typeof AttributesSchema>>().toEqualTypeOf<
      z.infer<typeof ZodAttributesSchema>
    >();
  });
});

describe("frozen", () => {
  it("freezes the output", () => {
    const out = v.parse(frozen(v.object({ x: v.number() })), { x: 1 });
    expect(Object.isFrozen(out)).toBe(true);
  });
});

describe("parseWith", () => {
  it("returns a Result for Valibot schemas", () => {
    const ok = parseWith(MoneySchema, { amount: 100, currency: "JPY" });
    expect(ok).toEqual({ ok: true, value: { amount: 100, currency: "JPY" } });
    const bad = parseWith(MoneySchema, { amount: -1, currency: "JPY" });
    expect(bad.ok).toBe(false);
  });
});
