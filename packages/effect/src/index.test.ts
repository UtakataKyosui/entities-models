import {
  createItem,
  type DomainError,
  domainError,
  err,
  fixedClock,
  type Item,
  type OpContext,
  ok,
  parseItem,
  type Result,
  sequentialIdGenerator,
} from "@utakatakyosui/btsu/models";
import * as Effect from "effect/Effect";
import * as EffectResult from "effect/Result";
import { describe, expect, expectTypeOf, it } from "vitest";
import {
  fromEffectResult,
  persistEffect,
  toEffect,
  toEffectResult,
} from "./index.js";

const ctx: OpContext = {
  clock: fixedClock("2026-01-01T00:00:00.000Z"),
  ids: sequentialIdGenerator("t"),
};
const notFound = domainError("NOT_FOUND", "missing");
/** A failure typed as `Result<T>` (a function, so the declared union is not narrowed). */
const missing = <T>(): Result<T> => err(notFound);

/** Runs an effect and returns its outcome as an `effect/Result` (never rejects for typed errors). */
const run = <A, E>(eff: Effect.Effect<A, E>) =>
  Effect.runPromise(Effect.result(eff));

describe("toEffectResult / fromEffectResult", () => {
  it("converts a success", () => {
    const r = toEffectResult(ok(1));
    expect(EffectResult.isSuccess(r)).toBe(true);
    if (EffectResult.isSuccess(r)) expect(r.success).toBe(1);
  });
  it("converts a failure", () => {
    const failed = missing<number>();
    const r = toEffectResult(failed);
    expectTypeOf(r).toEqualTypeOf<EffectResult.Result<number, DomainError>>();
    expect(EffectResult.isFailure(r)).toBe(true);
    if (EffectResult.isFailure(r)) expect(r.failure).toBe(notFound);
  });
  it("converts back from effect/Result", () => {
    expect(fromEffectResult(EffectResult.succeed("a"))).toEqual(ok("a"));
    expect(fromEffectResult(EffectResult.fail(notFound))).toEqual(
      err(notFound),
    );
  });
  it("round-trips", () => {
    const good: Result<number> = ok(3);
    const bad = missing<number>();
    expect(fromEffectResult(toEffectResult(good))).toEqual(good);
    expect(fromEffectResult(toEffectResult(bad))).toEqual(bad);
  });
  it("produces plain JSON-serializable objects", () => {
    const r = fromEffectResult(EffectResult.fail(notFound));
    expect(JSON.parse(JSON.stringify(r))).toEqual({
      ok: false,
      error: { code: "NOT_FOUND", message: "missing" },
    });
  });
});

describe("toEffect", () => {
  it("succeeds with the value", async () => {
    expect(await Effect.runPromise(toEffect(ok(42)))).toBe(42);
  });
  it("fails with the error in the typed error channel", async () => {
    const failed = missing<number>();
    const eff = toEffect(failed);
    expectTypeOf(eff).toEqualTypeOf<Effect.Effect<number, DomainError>>();
    const r = await run(eff);
    expect(EffectResult.isFailure(r) && r.failure).toBe(notFound);
  });
  it("works with Effect.gen", async () => {
    const program = Effect.gen(function* () {
      const item = yield* toEffect(createItem({ name: "Milk" }, ctx));
      return item.name;
    });
    expect(await Effect.runPromise(program)).toBe("Milk");
  });
});

describe("persistEffect", () => {
  const created = (): Result<Item> => createItem({ name: "Milk" }, ctx);

  it("is lazy and sends when run", async () => {
    let calls = 0;
    const eff = persistEffect(created(), (item) => {
      calls++;
      return Promise.resolve(item.name);
    });
    expect(calls).toBe(0);
    expect(await Effect.runPromise(eff)).toBe("Milk");
    expect(calls).toBe(1);
  });

  it("validates the response with options.parse", async () => {
    const input = created();
    const eff = persistEffect(
      input,
      async (item) => JSON.parse(JSON.stringify(item)) as unknown,
      { parse: parseItem },
    );
    expectTypeOf(eff).toEqualTypeOf<Effect.Effect<Item, DomainError>>();
    expect(await Effect.runPromise(eff)).toEqual(input.ok && input.value);
  });

  it("fails with VALIDATION_FAILED for an invalid response", async () => {
    const r = await run(
      persistEffect(created(), async () => ({ nope: 1 }), {
        parse: parseItem,
      }),
    );
    expect(EffectResult.isFailure(r) && r.failure.code).toBe(
      "VALIDATION_FAILED",
    );
  });

  it("fails with SEND_FAILED when send rejects", async () => {
    const cause = new Error("Network Error");
    const r = await run(persistEffect(created(), () => Promise.reject(cause)));
    expect(EffectResult.isFailure(r)).toBe(true);
    if (EffectResult.isFailure(r)) {
      expect(r.failure.code).toBe("SEND_FAILED");
      expect(r.failure.details?.cause).toBe(cause);
    }
  });

  it("fails with SEND_FAILED when send throws synchronously", async () => {
    const r = await run(
      persistEffect(created(), () => {
        throw new Error("sync");
      }),
    );
    expect(EffectResult.isFailure(r) && r.failure.code).toBe("SEND_FAILED");
  });

  it("passes an input failure through without calling send", async () => {
    let calls = 0;
    const failed = missing<Item>();
    const r = await run(
      persistEffect(failed, () => {
        calls++;
        return 1;
      }),
    );
    expect(EffectResult.isFailure(r) && r.failure).toBe(notFound);
    expect(calls).toBe(0);
  });
});
