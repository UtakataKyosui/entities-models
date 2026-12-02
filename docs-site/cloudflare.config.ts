import { defineConfig } from "cf/config";

export default defineConfig({
  worker: {
    name: "entities-models-docs",
    compatibilityDate: "2026-12-02",
    assets: {
      notFoundHandling: "404-page",
    },
  },
});
