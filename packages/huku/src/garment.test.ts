import { createItem, type ItemId } from "@utakatakyosui/btsu/models";
import { expect, expectTypeOf, test, vi } from "vitest";
import { filterGarments } from "./core.js";
import {
  createGarment,
  fixedClock,
  type GarmentId,
  parseGarment,
  sequentialIdGenerator,
  updateGarment,
} from "./index.js";

const at = "2026-01-01T00:00:00.000Z";
const input = { name: " 白いシャツ ", category: "トップス", size: "M" };

function context() {
  return { clock: fixedClock(at), ids: sequentialIdGenerator("garment") };
}

test("creates and parses a garment with its own ID type", () => {
  expectTypeOf<GarmentId>().not.toExtend<ItemId>();
  expectTypeOf<ItemId>().not.toExtend<GarmentId>();

  const ctx = context();
  const result = createGarment(input, ctx);
  expect(result).toEqual({
    ok: true,
    value: {
      ...input,
      name: "白いシャツ",
      id: "garment-1",
      createdAt: at,
      updatedAt: at,
    },
  });
  if (!result.ok) throw new Error(result.error.message);
  expect(Object.isFrozen(result.value)).toBe(true);
  expect(parseGarment(JSON.parse(JSON.stringify(result.value)))).toEqual(
    result,
  );

  const item = createItem({ name: "単3電池" }, ctx);
  if (!item.ok) throw new Error(item.error.message);
  expect(parseGarment(item.value)).toMatchObject({
    ok: false,
    error: { code: "VALIDATION_FAILED" },
  });
});

test("validates creation inputs before generating the ID or reading the clock", () => {
  const generate = vi.fn(() => "garment-1");
  const now = vi.fn(() => at);
  expect(
    createGarment(
      { ...input, category: " " },
      { ids: { generate }, clock: { now } },
    ),
  ).toMatchObject({ ok: false, error: { code: "VALIDATION_FAILED" } });
  expect(generate).not.toHaveBeenCalled();
  expect(now).not.toHaveBeenCalled();
});

test("updates a garment immutably and filters by wardrobe labels", () => {
  const ctx = context();
  const shirt = createGarment(input, ctx);
  const coat = createGarment(
    { name: "コート", category: "アウター", size: "M" },
    ctx,
  );
  if (!shirt.ok) throw new Error(shirt.error.message);
  if (!coat.ok) throw new Error(coat.error.message);

  const later = "2026-01-02T00:00:00.000Z";
  const updated = updateGarment(
    shirt.value,
    { size: null, color: " 白 " },
    {
      clock: fixedClock(later),
    },
  );
  if (!updated.ok) throw new Error(updated.error.message);
  expect(updated.value).toMatchObject({
    id: shirt.value.id,
    createdAt: at,
    updatedAt: later,
    color: "白",
  });
  expect(updated.value).not.toHaveProperty("size");
  expect(shirt.value.size).toBe("M");
  expect(filterGarments([updated.value, coat.value], { size: "M" })).toEqual([
    coat.value,
  ]);
  expect(
    filterGarments([updated.value, coat.value], {
      category: "トップス",
      size: "M",
    }),
  ).toEqual([]);
});
