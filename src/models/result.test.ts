import { describe, expect, expectTypeOf, it } from "vitest";
import { type DomainError, domainError, sendFailed } from "./errors.js";
import {
  andThen,
  err,
  fromPromise,
  isErr,
  isOk,
  map,
  ok,
  type Result,
  unwrapOr,
} from "./result.js";

describe("Result helpers", () => {
  it("ok wraps a value", () => {
    expect(ok(1)).toEqual({ ok: true, value: 1 });
  });
  it("err wraps an error", () => {
    const e = domainError("NOT_FOUND", "missing");
    expect(err(e)).toEqual({ ok: false, error: e });
  });
  it("isOk / isErr narrow", () => {
    const good: Result<number> = ok(2);
    const bad: Result<number> = err(domainError("NO_CHANGE", "same"));
    expect(isOk(good)).toBe(true);
    expect(isErr(good)).toBe(false);
    expect(isOk(bad)).toBe(false);
    expect(isErr(bad)).toBe(true);
    if (isOk(good)) expect(good.value).toBe(2);
    if (isErr(bad)) expect(bad.error.code).toBe("NO_CHANGE");
  });
});

/** A failure typed as `Result<T>` (a function, so the declared union is not narrowed). */
function missing<T>(): Result<T> {
  return err(domainError("NOT_FOUND", "missing"));
}

describe("map", () => {
  it("infers a never error type from a success-only input", () => {
    expectTypeOf(map(ok(1), String)).toEqualTypeOf<Result<string, never>>();
  });
  it("transforms a success", () => {
    expect(map(ok(2), (n) => n * 10)).toEqual(ok(20));
  });
  it("returns a failure unchanged without calling f", () => {
    const bad = missing<number>();
    let called = false;
    const r = map(bad, (n) => {
      called = true;
      return n + 1;
    });
    expect(r).toBe(bad);
    expect(called).toBe(false);
  });
});

describe("andThen", () => {
  const half = (n: number): Result<number> =>
    n % 2 === 0
      ? ok(n / 2)
      : err(domainError("INVALID_QUANTITY", "odd number"));

  it("chains successes", () => {
    expect(andThen(ok(8), half)).toEqual(ok(4));
    expect(andThen(andThen(ok(8), half), half)).toEqual(ok(2));
  });
  it("returns the failure from f", () => {
    const r = andThen(ok(3), half);
    expect(!r.ok && r.error.code).toBe("INVALID_QUANTITY");
  });
  it("short-circuits on an earlier failure", () => {
    const bad = missing<number>();
    let called = false;
    const r = andThen(bad, (n) => {
      called = true;
      return half(n);
    });
    expect(r).toBe(bad);
    expect(called).toBe(false);
  });
  it("unions different error types", () => {
    const start: Result<number> = ok(1);
    const r: Result<string, DomainError | string> = andThen(
      start,
      (): Result<string, string> => err("plain"),
    );
    expect(r).toEqual(err("plain"));
  });
});

describe("unwrapOr", () => {
  it("returns the value of a success", () => {
    expect(unwrapOr(ok(5), 0)).toBe(5);
  });
  it("returns the fallback for a failure", () => {
    const bad = missing<number>();
    expect(unwrapOr(bad, 0)).toBe(0);
    expect(unwrapOr(bad, null)).toBeNull();
  });
});

describe("fromPromise", () => {
  it("resolves a fulfilled promise to ok", async () => {
    expect(await fromPromise(Promise.resolve(1))).toEqual(ok(1));
  });
  it("resolves a rejection to err(reason) without mapError", async () => {
    const reason = new Error("boom");
    const r = await fromPromise(Promise.reject(reason));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toBe(reason);
  });
  it("maps a rejection with mapError", async () => {
    const reason = new Error("offline");
    const r = await fromPromise(Promise.reject(reason), sendFailed);
    expect(!r.ok && r.error.code).toBe("SEND_FAILED");
    if (!r.ok) expect(r.error.details?.cause).toBe(reason);
  });
  it("accepts a thenable", async () => {
    const thenable: PromiseLike<string> = {
      // biome-ignore lint/suspicious/noThenProperty: testing a thenable
      then: (onFulfilled) => Promise.resolve("x").then(onFulfilled),
    };
    expect(await fromPromise(thenable)).toEqual(ok("x"));
  });
});
