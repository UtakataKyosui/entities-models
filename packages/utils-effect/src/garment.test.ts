import {
  createGarment,
  type DomainError,
  fixedClock,
  type Garment,
  parseGarment,
  sequentialIdGenerator,
} from "@utakatakyosui/huku";
import { Effect, Result } from "effect";
import { expect, expectTypeOf, test, vi } from "vitest";
import {
  fromEffectResult,
  persistEffect,
  toEffect,
  toEffectResult,
} from "./index.js";

const ctx = {
  clock: fixedClock("2026-01-01T00:00:00.000Z"),
  ids: sequentialIdGenerator("garment"),
};

test("converts a garment result and lifts it into an Effect", async () => {
  const created = createGarment({ name: "シャツ", category: "トップス" }, ctx);
  expect(fromEffectResult(toEffectResult(created))).toEqual(created);

  const program = toEffect(created);
  expectTypeOf(program).toEqualTypeOf<Effect.Effect<Garment, DomainError>>();
  expect(await Effect.runPromise(program)).toMatchObject({ name: "シャツ" });
});

test("saves a garment lazily and validates the response", async () => {
  const created = createGarment({ name: "コート", category: "アウター" }, ctx);
  const send = vi.fn(async (garment: Garment) =>
    Object.fromEntries(Object.entries(garment)),
  );
  const program = persistEffect(created, send, { parse: parseGarment });
  expectTypeOf(program).toEqualTypeOf<Effect.Effect<Garment, DomainError>>();
  expect(send).not.toHaveBeenCalled();
  expect(await Effect.runPromise(program)).toMatchObject({ name: "コート" });
  expect(send).toHaveBeenCalledTimes(1);
});

test("returns invalid garment responses in the typed error channel", async () => {
  const created = createGarment({ name: "パンツ", category: "ボトムス" }, ctx);
  const program = persistEffect(created, async () => ({}), {
    parse: parseGarment,
  });
  const result = await Effect.runPromise(Effect.result(program));
  expect(Result.isFailure(result) && result.failure.code).toBe(
    "VALIDATION_FAILED",
  );
});
