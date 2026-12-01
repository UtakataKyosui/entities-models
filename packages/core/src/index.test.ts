import { describe, expect, it } from "vitest";
import { CORE_PACKAGE } from "./index.js";

describe("core placeholder", () => {
  it("exports the package name", () => {
    expect(CORE_PACKAGE).toBe("@entities-models/core");
  });
});
