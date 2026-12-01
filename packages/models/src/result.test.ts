import { describe, expect, it } from "vitest";
import { domainError } from "./errors.js";
import { err, isErr, isOk, ok, type Result } from "./result.js";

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
