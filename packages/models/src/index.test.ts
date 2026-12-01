import { describe, expect, it } from "vitest";
import { MODELS_PACKAGE } from "./index.js";

describe("models placeholder", () => {
  it("exports the package name", () => {
    expect(MODELS_PACKAGE).toBe("@entities-models/models");
  });
});
