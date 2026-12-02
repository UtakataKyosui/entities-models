import { defineConfig } from "@rslib/core";

export default defineConfig({
  source: {
    entry: { index: ["./src/**/*.ts", "!./src/**/*.test.ts"] },
    tsconfigPath: "./tsconfig.build.json",
  },
  lib: [{ format: "esm", bundle: false, dts: true, syntax: "es2023" }],
  output: { target: "node", cleanDistPath: true },
});
