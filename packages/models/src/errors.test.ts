import { describe, expect, it } from "vitest";
import { domainError } from "./errors.js";

describe("domainError", () => {
  it("omits the details key when not given", () => {
    const e = domainError("NOT_FOUND", "missing");
    expect(e).toEqual({ code: "NOT_FOUND", message: "missing" });
    expect(Object.hasOwn(e, "details")).toBe(false);
  });
  it("keeps details when given", () => {
    expect(
      domainError("INSUFFICIENT_QUANTITY", "too few", {
        available: 1,
        requested: 2,
      }),
    ).toEqual({
      code: "INSUFFICIENT_QUANTITY",
      message: "too few",
      details: { available: 1, requested: 2 },
    });
  });
});
