import { describe, expect, it } from "vitest";
import { domainError, sendFailed } from "./errors.js";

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

describe("sendFailed", () => {
  it("keeps the original Error in details.cause and copies its message", () => {
    const cause = new Error("Network Error");
    const e = sendFailed(cause);
    expect(e.code).toBe("SEND_FAILED");
    expect(e.message).toBe("send failed: Network Error");
    expect(e.details?.cause).toBe(cause);
  });
  it("stringifies a non-Error cause", () => {
    const e = sendFailed(503);
    expect(e.message).toBe("send failed: 503");
    expect(e.details?.cause).toBe(503);
  });
});
