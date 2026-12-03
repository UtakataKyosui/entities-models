import {
  fixedClock,
  type Result,
  sequentialIdGenerator,
} from "@utakatakyosui/utils-core";
import { describe, expect, expectTypeOf, it, vi } from "vitest";
import {
  type Asset,
  type AssetId,
  type CreateAssetInput,
  createAsset,
  parseAsset,
  updateAsset,
} from "./asset.js";
import type { ExpensePlanId } from "./models.js";

const at = "2026-03-05T00:00:00.000Z";
const later = "2026-03-06T00:00:00.000Z";
const input: CreateAssetInput = {
  name: " 普通預金 ",
  kind: "bank",
  balance: { amount: "350000.50", currency: "JPY" },
  monthlyContribution: { amount: "30000", currency: "JPY" },
};

function unwrap<T>(r: Result<T>): T {
  if (!r.ok) throw new Error(r.error.message);
  return r.value;
}
const ctx = () => ({
  clock: fixedClock(at),
  ids: sequentialIdGenerator("asset"),
});

describe("createAsset", () => {
  it("creates a frozen, canonical, JSON-safe asset usable for purchases by default", () => {
    const asset = unwrap(createAsset(input, ctx()));
    expect(asset).toEqual({
      name: "普通預金",
      kind: "bank",
      balance: { amount: "350000.5", currency: "JPY" },
      monthlyContribution: { amount: "30000", currency: "JPY" },
      usableForPurchases: true,
      id: "asset-1",
      createdAt: at,
      updatedAt: at,
    });
    expect(Object.isFrozen(asset)).toBe(true);
    expect(Object.isFrozen(asset.balance)).toBe(true);
    expect(unwrap(parseAsset(JSON.parse(JSON.stringify(asset))))).toEqual(
      asset,
    );
  });

  it("keeps an explicit usableForPurchases and omits unset optional fields", () => {
    const asset = unwrap(
      createAsset(
        {
          name: "生活防衛資金",
          kind: "cash",
          balance: { amount: "500000", currency: "JPY" },
          usableForPurchases: false,
        },
        ctx(),
      ),
    );
    expect(asset.usableForPurchases).toBe(false);
    expect("monthlyContribution" in asset).toBe(false);
    expect("notes" in asset).toBe(false);
  });

  it.each([
    [{ ...input, name: "  " }],
    [{ ...input, balance: { amount: "1e5", currency: "JPY" } }],
    [{ ...input, balance: { amount: "-1", currency: "JPY" } }],
    [{ ...input, kind: "crypto" as never }],
    [{ ...input, notes: "x".repeat(2001) }],
  ])("rejects invalid input before calling ids or clock", (bad) => {
    const now = vi.fn(() => at);
    const generate = vi.fn(() => "asset-1");
    const result = createAsset(bad, { clock: { now }, ids: { generate } });
    expect(result).toMatchObject({
      ok: false,
      error: { code: "VALIDATION_FAILED" },
    });
    expect(now).not.toHaveBeenCalled();
    expect(generate).not.toHaveBeenCalled();
  });

  it("rejects a monthly contribution in another currency", () => {
    const now = vi.fn(() => at);
    const generate = vi.fn(() => "asset-1");
    const result = createAsset(
      { ...input, monthlyContribution: { amount: "100", currency: "USD" } },
      { clock: { now }, ids: { generate } },
    );
    expect(result).toMatchObject({
      ok: false,
      error: {
        code: "VALIDATION_FAILED",
        details: {
          issues: [
            expect.objectContaining({
              path: ["monthlyContribution", "currency"],
            }),
          ],
        },
      },
    });
    expect(now).not.toHaveBeenCalled();
    expect(generate).not.toHaveBeenCalled();
  });

  it("brands IDs separately from expense plans", () => {
    expectTypeOf<AssetId>().not.toExtend<ExpensePlanId>();
    expectTypeOf<ExpensePlanId>().not.toExtend<AssetId>();
    expectTypeOf<Asset["id"]>().toEqualTypeOf<AssetId>();
  });
});

describe("parseAsset", () => {
  it("rejects unknown keys, explicit undefined and mismatched currencies", () => {
    const asset = unwrap(createAsset(input, ctx()));
    expect(parseAsset({ ...asset, extra: 1 }).ok).toBe(false);
    expect(parseAsset({ ...asset, notes: undefined }).ok).toBe(false);
    expect(
      parseAsset({
        ...asset,
        monthlyContribution: { amount: "1", currency: "USD" },
      }).ok,
    ).toBe(false);
  });
});

describe("updateAsset", () => {
  it("keeps undefined, clears null, and does not mutate the input", () => {
    const asset = unwrap(createAsset({ ...input, notes: "給与口座" }, ctx()));
    const snapshot = structuredClone(asset);
    const updated = unwrap(
      updateAsset(
        asset,
        {
          name: undefined,
          balance: { amount: "320000.00", currency: "JPY" },
          monthlyContribution: null,
          usableForPurchases: false,
          notes: undefined,
        },
        { clock: fixedClock(later) },
      ),
    );
    expect(updated).toEqual({
      name: "普通預金",
      kind: "bank",
      balance: { amount: "320000", currency: "JPY" },
      usableForPurchases: false,
      notes: "給与口座",
      id: "asset-1",
      createdAt: at,
      updatedAt: later,
    });
    expect("monthlyContribution" in updated).toBe(false);
    expect(Object.isFrozen(updated)).toBe(true);
    expect(asset).toEqual(snapshot);
    expect(
      unwrap(
        updateAsset(updated, { notes: null }, { clock: fixedClock(later) }),
      ),
    ).not.toHaveProperty("notes");
  });

  it("rejects invalid merged records before reading the clock", () => {
    const asset = unwrap(createAsset(input, ctx()));
    const now = vi.fn(() => later);
    expect(
      updateAsset(
        asset,
        { balance: { amount: "100", currency: "USD" } },
        { clock: { now } },
      ),
    ).toMatchObject({
      ok: false,
      error: {
        code: "VALIDATION_FAILED",
        details: {
          issues: [
            expect.objectContaining({
              path: ["monthlyContribution", "currency"],
            }),
          ],
        },
      },
    });
    expect(
      updateAsset(asset, { name: "  " }, { clock: { now } }),
    ).toMatchObject({ ok: false, error: { code: "VALIDATION_FAILED" } });
    expect(
      updateAsset(
        asset,
        { monthlyContribution: { amount: "1e3", currency: "JPY" } },
        { clock: { now } },
      ),
    ).toMatchObject({ ok: false, error: { code: "VALIDATION_FAILED" } });
    expect(now).not.toHaveBeenCalled();
  });

  it("changes the currency when balance and contribution change together", () => {
    const asset = unwrap(createAsset(input, ctx()));
    const updated = unwrap(
      updateAsset(
        asset,
        {
          balance: { amount: "1000", currency: "USD" },
          monthlyContribution: { amount: "100", currency: "USD" },
        },
        { clock: fixedClock(later) },
      ),
    );
    expect(updated.balance).toEqual({ amount: "1000", currency: "USD" });
    expect(updated.monthlyContribution).toEqual({
      amount: "100",
      currency: "USD",
    });
  });
});
