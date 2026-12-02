import { copyFile, mkdir } from "node:fs/promises";
import { build } from "esbuild";

await mkdir("dist/demo", { recursive: true });
await copyFile("examples/index.html", "dist/demo/index.html");
await build({
  entryPoints: ["examples/loan.ts"],
  outfile: "dist/demo/loan.js",
  bundle: true,
  format: "esm",
  minify: true,
});
