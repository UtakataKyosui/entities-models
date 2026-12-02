# ドキュメントサイト

Blume で [パッケージガイド](docs/index.md) と [保存・キャッシュのガイド](docs/saving.md) を静的 HTML に変換し、貸出デモと一緒に Cloudflare Workers Static Assets で配信します。

## ローカルで確認する

Node.js 22.19 以上を使い、リポジトリのルートで実行します。

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm --filter entities-models-docs docs:check
pnpm --filter entities-models-docs docs:build
pnpm --filter entities-models-docs docs:preview
```

Blume が表示した URL でサイトを開きます。保存ガイドから貸出デモを開けます。編集後は再ビルドしてください。

## Cloudflare Workers に公開する

`docs:build` の出力先は `docs-site/dist` です。Cloudflare CLI の `cf deploy ./dist` が、その出力を静的アセットとして配信します。Worker 名とルーティングは `cloudflare.config.ts` で指定します。手元から公開する場合は `pnpm --filter entities-models-docs exec cf auth login` でサインインし、対象の Cloudflare アカウントと Worker 名を確認してください。

```sh
pnpm --filter entities-models-docs docs:dry-run
pnpm --filter entities-models-docs docs:deploy
```

GitHub Actions で公開するには、リポジトリの `DOCS_DEPLOY` 変数を `true` に設定し、GitHub Environment `docs` に `CLOUDFLARE_ACCOUNT_ID` と `CLOUDFLARE_API_TOKEN` を Secrets として登録します。初回だけ手動で実行する場合は、Actions の **Deploy documentation** を `main` から起動できます。公開 URL が決まったら、Environment の `DOCS_SITE_URL` 変数とルート README に設定します。Blume はこの URL からサイトマップを生成します。

## 更新履歴

パッケージの更新内容は Changeset に書きます。npm 公開を有効にしたリポジトリでは、バージョン更新 PR のマージ後に Publish が npm へ公開し、GitHub Releases にリリースノートを掲載します。[リリース手順](../CONTRIBUTING.md#リリース)を参照してください。

Blume はビルド時に [GitHub Releases](https://github.com/UtakataKyosui/entities-models/releases) を読み、公開済みの正式リリースを `/changelog` に掲載します。Actions では読み取り専用の `GITHUB_TOKEN` をビルドに渡します。サイトは `main` の更新と手動で公開されたリリースに加え、Changesets の公開ジョブが成功した直後にも再ビルドされます。GitHub の自動トークンで作ったリリースは通常の release イベントでワークフローを起動しないため、Publish から同じデプロイを直接呼び出しています。
