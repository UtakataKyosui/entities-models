import { spawnSync } from "node:child_process";
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";

test("published shared and domain entry points work without btsu installed", () => {
  const packages = fileURLToPath(new URL("../../", import.meta.url));
  const temp = mkdtempSync(join(tmpdir(), "utils-core-isolation-"));
  const installed = new Set<string>();
  function install(name: string, source: string) {
    if (installed.has(name)) return;
    installed.add(name);
    expect(name).not.toBe("@utakatakyosui/btsu");
    const manifest = JSON.parse(
      readFileSync(join(source, "package.json"), "utf8"),
    );
    const destination = join(temp, "node_modules", name);
    mkdirSync(destination, { recursive: true });
    // Use the files consumers receive, without any workspace node_modules links.
    writeFileSync(join(destination, "package.json"), JSON.stringify(manifest));
    cpSync(join(source, "dist"), join(destination, "dist"), {
      recursive: true,
    });
    const require = createRequire(join(source, "package.json"));
    for (const dependency of Object.keys({
      ...manifest.dependencies,
      ...manifest.peerDependencies,
    })) {
      if (manifest.peerDependenciesMeta?.[dependency]?.optional) continue;
      if (dependency.startsWith("@utakatakyosui/")) {
        install(
          dependency,
          join(packages, dependency.slice("@utakatakyosui/".length)),
        );
      } else {
        const target = join(temp, "node_modules", dependency);
        if (!installed.has(dependency)) {
          installed.add(dependency);
          mkdirSync(dirname(target), { recursive: true });
          symlinkSync(
            dirname(require.resolve(`${dependency}/package.json`)),
            target,
          );
        }
      }
    }
  }
  try {
    for (const name of [
      "utils-core",
      "huku",
      "kurashi",
      "shishutsu",
      "utils-effect",
    ]) {
      install(`@utakatakyosui/${name}`, join(packages, name));
    }
    const script = join(temp, "smoke.mjs");
    writeFileSync(
      script,
      `
      import assert from "node:assert/strict";
      import { defaultContext, ok, persist } from "@utakatakyosui/utils-core";
      import { createGarment } from "@utakatakyosui/huku";
      import "@utakatakyosui/huku/models";
      import { createInMemoryRepository, getOrError } from "@utakatakyosui/huku/core";
      import "@utakatakyosui/kurashi";
      import "@utakatakyosui/kurashi/models";
      import "@utakatakyosui/kurashi/core";
      import { createAsset } from "@utakatakyosui/shishutsu";
      import "@utakatakyosui/shishutsu/models";
      import {
        suggestPurchaseMonthsFromAssets,
        sumDecimalMoney,
      } from "@utakatakyosui/shishutsu/core";
      import { toEffect } from "@utakatakyosui/utils-effect";
      import { Effect } from "effect";
      const garment = createGarment({ name: "Shirt", category: "Tops" }, defaultContext);
      assert.equal(garment.ok, true);
      const repo = createInMemoryRepository([garment.value]);
      assert.deepEqual(await getOrError(repo, garment.value.id, "Garment"), garment);
      assert.deepEqual(await persist(ok(2), n => n + 1), ok(3));
      assert.equal(await Effect.runPromise(toEffect(ok(4))), 4);
      const total = sumDecimalMoney([
        { amount: "0.1", currency: "USD" },
        { amount: "0.2", currency: "USD" },
      ]);
      assert.equal(total.ok, true);
      assert.deepEqual(total.value, [{ amount: "0.3", currency: "USD" }]);
      const asset = createAsset(
        { name: "Wallet", kind: "cash", balance: { amount: "100", currency: "USD" } },
        defaultContext,
      );
      assert.equal(asset.ok, true);
      assert.deepEqual(
        suggestPurchaseMonthsFromAssets([], [asset.value], "2026-04"),
        ok([]),
      );
    `,
    );
    const result = spawnSync(process.execPath, [script], { encoding: "utf8" });
    expect(result.error).toBeUndefined();
    expect(result.status, result.stderr).toBe(0);
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
});
