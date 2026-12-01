import { defineConfig } from "tsdown";

export default defineConfig({
  entry: {
    index: "src/models/index.ts",
    core: "src/core/index.ts",
    effect: "src/effect/index.ts",
  },
  format: ["esm"],
  dts: true,
  clean: true,
});
