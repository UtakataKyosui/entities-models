# 開発ガイド

## 開発環境

Node.js 22 以上と、ルートの `package.json` の `packageManager` で指定した pnpm を使います。Temporal を使う kurashi の全テストを実行する場合は、CI と同じ Node.js 26 を使用してください。

パッケージ一覧と利用方法は [README.md](README.md#パッケージを選ぶ) を参照してください。

## 開発と検証

```sh
pnpm install
pnpm build
pnpm typecheck
pnpm test         # ワークスペースのビルド後に実行
pnpm lint         # biome check
pnpm check:package # publint + attw（先に pnpm build が必要）
```

`pnpm build` は依存先のパッケージを先にビルドします。コード変更時はビルド後にテスト・型チェック・lint を実行し、ビルド設定や公開 API の export を変更した場合は `pnpm check:package` も実行してください。

全パッケージはルートの `rslib.config.mts` を使い、`src` のディレクトリ構成を保ったまま ESM と型定義を `dist` に出力します。公開する import パスは各パッケージの `package.json` の `exports` で管理します。

特定のテストに絞る場合も、先にワークスペースをビルドします。

```sh
pnpm build
pnpm exec vitest run packages/btsu/src/core/stock.test.ts
```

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

公開は npm の [Trusted Publishing](https://docs.npmjs.com/trusted-publishers)（OIDC）だけで行います。ワークフローは npm のトークンを使いません。

### 初回セットアップ

Trusted Publishing は公開済みのパッケージごとに npmjs.com で設定します。新しいパッケージは CI から初回公開できないため、version PR をマージしたあとに手元で初回公開してから設定します。

1. npm にログインする（`npm login`）。
2. ローカルで初回公開する。

   ```sh
   pnpm install
   pnpm build
   pnpm --filter @utakatakyosui/utils-core publish
   pnpm --filter @utakatakyosui/btsu publish
   pnpm --filter @utakatakyosui/huku publish
   pnpm --filter @utakatakyosui/kurashi publish
   pnpm --filter @utakatakyosui/shishutsu publish
   pnpm --filter @utakatakyosui/utils-effect publish
   ```

   公開が必要なパッケージを上の依存順で実行してください。

3. npmjs.com の各パッケージの Settings → Trusted publishing で GitHub Actions を追加する。
   - Organization or user: `UtakataKyosui`
   - Repository: `entities-models`
   - Workflow filename: `publish.yml`
   - Environment name: `npm`
   - Allowed actions: `npm publish` を許可する（初期設定では `npm stage publish` だけが許可される）

   新しい設定は、2 日以内に最初の公開が成功しないと失効します。次のバージョンを公開する直前に設定してください。失効した設定は削除して作り直します。
4. GitHub リポジトリの Settings → Environments で Environment `npm` を作成する（publish ジョブが使う）。必要なら Deployment branches を `main` に制限する。
5. GitHub リポジトリの Settings → Actions → General で「Allow GitHub Actions to create and approve pull requests」を有効にする。
6. リポジトリ変数 `NPM_PUBLISH` を `true` に設定する（`gh variable set NPM_PUBLISH --body true`）。未設定の間、ワークフローは version PR の作成だけを行い、公開はしない。

`publishConfig.registry` で公開先を `https://registry.npmjs.org/` に固定しています。pnpm の registry 設定をミラーに向けていても、公開先は変わりません。
