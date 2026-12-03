import { defineConfig } from "blume";
import { filesystem, githubReleases } from "blume/sources";

const site = process.env.DOCS_SITE_URL?.trim();

export default defineConfig({
  title: "entities-models",
  description:
    "持ち物・服・生活の定期タスク・支出予定を扱う TypeScript ライブラリ",
  ...(site ? { deployment: { site } } : {}),
  content: {
    sources: [
      filesystem({ root: "docs" }),
      githubReleases({
        owner: "UtakataKyosui",
        repo: "entities-models",
        prefix: "changelog",
      }),
    ],
  },
  i18n: {
    defaultLocale: "ja",
    locales: [{ code: "ja", label: "日本語" }],
    hideDefaultLocalePrefix: true,
  },
});
