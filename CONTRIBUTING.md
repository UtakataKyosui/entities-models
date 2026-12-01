# 開発ガイド

## 開発

```sh
pnpm install
pnpm build
pnpm typecheck
pnpm test         # ワークスペースのビルド後に実行
pnpm lint         # biome check
pnpm check:package # publint + attw（先に pnpm build が必要）
```

物のモデルとコアは `packages/btsu`、服のモデルとコアは `packages/huku`、生活の定期タスクは `packages/kurashi`、共通の型・検証・時刻/ID生成・永続化は `packages/utils-core`、共通の Effect 連携は `packages/utils-effect` にあります。`pnpm build` は依存先のパッケージを先にビルドします。kurashi のテストには Temporal API が使える Node.js が必要です。

共通の型・関数・スキーマは `btsu` を含む各パッケージ内でも `@utakatakyosui/utils-core` から直接 import してください。`btsu` の再エクスポートは既存利用者との互換性のために維持しています。

Temporal がない環境では kurashi の日付計算・操作テストをスキップし、未対応時のエラーを検証します。CI の Node.js 26 ジョブでは全テストを実行します。

設計は [docs/design.md](docs/design.md)、未対応の課題は [docs/follow-ups.md](docs/follow-ups.md) にまとめています。

### GitHub Actions の固定

ワークフローが使う action は、[`gh actions-lock`](https://github.com/github/gh-actions-lock) でコミット SHA に固定し、`.github/workflows/actions.lock` に記録しています。PR と `main` への push では Actions Lock ワークフローが lockfile を検証します。

ワークフローを追加したり `uses:` を変更したりしたら、lockfile を更新してコミットしてください。

```sh
gh extension install github/gh-actions-lock   # 初回のみ
gh actions-lock
```

## リリース

バージョン管理と npm への公開は [Changesets](https://changesets.dev) と GitHub Actions（`.github/workflows/publish.yml`）で行います。

1. 変更を含む PR で `pnpm changeset` を実行し、生成された `.changeset/*.md` をコミットする。
2. PR が `main` にマージされると、Publish ワークフローが「chore: version packages」PR を作成・更新する（バージョン番号と CHANGELOG の更新）。
3. その PR をマージすると、ビルド・型チェック・テスト・パッケージ検査の後に npm へ公開し、GitHub Release を作成する。

Changeset では変更したパッケージを選びます。公開ジョブは Changesets の公開プランに含まれるバージョンをパックして公開します。version PR には更新後のロックファイルも含まれます。

公開は npm の [Trusted Publishing](https://docs.npmjs.com/trusted-publishers)（OIDC）で行うため、npm トークンは使いません。

### 初回セットアップ

Trusted Publishing は公開済みのパッケージごとに npmjs.com で設定します。初回公開するパッケージは、version PR のマージ後に手動で公開します。

1. npm にログインする（`npm login`）。
2. ローカルで初回公開する。

   ```sh
   pnpm install
   pnpm build
   pnpm --filter @utakatakyosui/btsu publish
   pnpm --filter @utakatakyosui/huku publish
   pnpm --filter @utakatakyosui/utils-effect publish
   ```

   公開が必要なパッケージを上の依存順で実行してください。

3. npmjs.com の各パッケージの Settings → Trusted publishing で GitHub Actions を追加する。
   - Organization or user: `UtakataKyosui`
   - Repository: `entities-models`
   - Workflow filename: `publish.yml`
   - Environment name: `npm`
   - Allowed actions: `npm publish` を許可する
4. GitHub リポジトリの Settings → Environments で Environment `npm` を作成する（publish ジョブが使う）。必要なら Deployment branches を `main` に制限する。
5. GitHub リポジトリの Settings → Actions → General で「Allow GitHub Actions to create and approve pull requests」を有効にする。
6. リポジトリ変数 `NPM_PUBLISH` を `true` に設定する（`gh variable set NPM_PUBLISH --body true`）。未設定の間、ワークフローは version PR の作成だけを行い、公開はしない。

`publishConfig.registry` で公開先を `https://registry.npmjs.org/` に固定しています。pnpm の registry 設定をミラーに向けていても、公開先は変わりません。
