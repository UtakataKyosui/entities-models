import { createItem, type ItemId } from "@utakatakyosui/btsu/models";
import { expect, expectTypeOf, test, vi } from "vitest";
import { filterGarments, suggestGarmentLabels } from "./core.js";
import {
  createGarment,
  disposeGarment,
  fixedClock,
  type GarmentId,
  parseGarment,
  restoreGarment,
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

function wardrobe() {
  const ctx = context();
  const specs = [
    { name: "a", category: "トップス", brand: "B" },
    { name: "b", category: "トップス", brand: "A" },
    { name: "c", category: "アウター", brand: "B" },
    { name: "d", category: "トップス" },
    { name: "e", category: "ボトムス", brand: "a" },
    { name: "f", category: "アウター", brand: "A" },
  ];
  return specs.map((spec) => {
    const garment = createGarment(spec, ctx);
    if (!garment.ok) throw new Error(garment.error.message);
    return garment.value;
  });
}

test("suggests brand and category labels with counts", () => {
  const garments = wardrobe();
  expect(suggestGarmentLabels(garments)).toEqual({
    brands: [
      { label: "A", count: 2 },
      { label: "B", count: 2 },
      { label: "a", count: 1 },
    ],
    categories: [
      { label: "トップス", count: 3 },
      { label: "アウター", count: 2 },
      { label: "ボトムス", count: 1 },
    ],
  });
});

test("label counts match filterGarments and ignore input order", () => {
  const garments = wardrobe();
  const suggestions = suggestGarmentLabels(garments);
  for (const { label, count } of suggestions.brands) {
    expect(filterGarments(garments, { brand: label })).toHaveLength(count);
  }
  for (const { label, count } of suggestions.categories) {
    expect(filterGarments(garments, { category: label })).toHaveLength(count);
  }
  expect(suggestGarmentLabels([...garments].reverse())).toEqual(suggestions);
  expect(suggestions.brands.reduce((sum, { count }) => sum + count, 0)).toBe(
    garments.filter((garment) => garment.brand !== undefined).length,
  );
});

test("suggests nothing for empty input or garments without brands", () => {
  expect(suggestGarmentLabels([])).toEqual({ brands: [], categories: [] });
  const [, , , noBrand] = wardrobe();
  if (!noBrand) throw new Error("missing garment");
  expect(suggestGarmentLabels([noBrand])).toEqual({
    brands: [],
    categories: [{ label: "トップス", count: 1 }],
  });
});

function makeGarments() {
  const ctx = context();
  const shirt = createGarment(input, ctx);
  const coat = createGarment({ name: "コート", category: "アウター" }, ctx);
  if (!shirt.ok) throw new Error(shirt.error.message);
  if (!coat.ok) throw new Error(coat.error.message);
  return { shirt: shirt.value, coat: coat.value };
}

test("parses records saved without a disposal as active garments", () => {
  const { shirt } = makeGarments();
  const parsed = parseGarment(JSON.parse(JSON.stringify(shirt)));
  expect(parsed).toEqual({ ok: true, value: shirt });
  expect(shirt).not.toHaveProperty("disposal");
});

test("disposes of a garment, keeping its record, and restores it", () => {
  const { shirt } = makeGarments();
  const later = "2026-02-03T04:05:06.000Z";
  const disposed = disposeGarment(
    shirt,
    { reason: "given" },
    {
      clock: fixedClock(later),
    },
  );
  if (!disposed.ok) throw new Error(disposed.error.message);
  expect(disposed.value).toEqual({
    ...shirt,
    disposal: { reason: "given", date: "2026-02-03" },
    updatedAt: later,
  });
  expect(Object.isFrozen(disposed.value.disposal)).toBe(true);
  expect(shirt).not.toHaveProperty("disposal");
  expect(parseGarment(JSON.parse(JSON.stringify(disposed.value)))).toEqual(
    disposed,
  );

  const edited = updateGarment(
    disposed.value,
    { notes: "メモ" },
    {
      clock: fixedClock(later),
    },
  );
  expect(edited).toMatchObject({
    ok: true,
    value: { disposal: { reason: "given", date: "2026-02-03" } },
  });

  const restored = restoreGarment(disposed.value, {
    clock: fixedClock("2026-03-01T00:00:00.000Z"),
  });
  expect(restored).toEqual({
    ok: true,
    value: { ...shirt, updatedAt: "2026-03-01T00:00:00.000Z" },
  });
});

test("uses an explicit disposal date and validates it", () => {
  const { shirt } = makeGarments();
  const ctx = { clock: fixedClock(at) };
  expect(
    disposeGarment(shirt, { reason: "sold", date: "2025-12-31" }, ctx),
  ).toMatchObject({
    ok: true,
    value: { disposal: { reason: "sold", date: "2025-12-31" } },
  });
  expect(
    disposeGarment(shirt, { reason: "sold", date: "2025-02-30" }, ctx),
  ).toMatchObject({ ok: false, error: { code: "VALIDATION_FAILED" } });
  expect(disposeGarment(shirt, { reason: "lost" as never }, ctx)).toMatchObject(
    { ok: false, error: { code: "VALIDATION_FAILED" } },
  );
  expect(
    parseGarment({ ...shirt, disposal: { reason: "sold" } }),
  ).toMatchObject({ ok: false, error: { code: "VALIDATION_FAILED" } });
});

test("rejects repeated disposal and restoring an active garment", () => {
  const { shirt } = makeGarments();
  const ctx = { clock: fixedClock(at) };
  const disposed = disposeGarment(shirt, { reason: "discarded" }, ctx);
  if (!disposed.ok) throw new Error(disposed.error.message);
  expect(disposeGarment(disposed.value, { reason: "sold" }, ctx)).toMatchObject(
    { ok: false, error: { code: "INVALID_TRANSITION" } },
  );
  expect(restoreGarment(shirt, ctx)).toMatchObject({
    ok: false,
    error: { code: "INVALID_TRANSITION" },
  });
});

test("filters active or disposed garments and keeps existing filters", () => {
  const { shirt, coat } = makeGarments();
  const disposed = disposeGarment(
    shirt,
    { reason: "given" },
    {
      clock: fixedClock(at),
    },
  );
  if (!disposed.ok) throw new Error(disposed.error.message);
  const all = [disposed.value, coat];

  expect(filterGarments(all)).toEqual(all);
  expect(filterGarments(all, { category: "トップス" })).toEqual([
    disposed.value,
  ]);
  expect(filterGarments(all, { disposed: false })).toEqual([coat]);
  expect(filterGarments(all, { disposed: true })).toEqual([disposed.value]);
  expect(
    filterGarments(all, { disposed: false, category: "トップス" }),
  ).toEqual([]);
});
