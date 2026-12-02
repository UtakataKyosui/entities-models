# Repository Agent Skills

このディレクトリは、リポジトリを clone したエージェントが共通で使う Skill を管理します。
グローバルインストールや追加の実行時依存は不要です。新しい Skill は次のターンから利用できます。
ルートの `AGENTS.md` に使い分けと、このリポジトリ固有の制約を記載しています。

## 導入した Skill

| Skill                   | 用途・選定理由                                                | 配布元                                                                                                            | 固定コミット                               | ライセンス                       |
| ----------------------- | ------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | ------------------------------------------ | -------------------------------- |
| vitest                  | 全パッケージの単体テスト・型テスト。Vitest 5.1系の資料        | [antfu/skills](https://github.com/antfu/skills/tree/0ecc25a6dcc805074133f7315fb6965450c70990/skills/vitest)       | `0ecc25a6dcc805074133f7315fb6965450c70990` | [MIT](UPSTREAM-LICENSE-antfu.md) |
| pnpm                    | pnpm 12のworkspace依存・lockfile・CI                          | [antfu/skills](https://github.com/antfu/skills/tree/0ecc25a6dcc805074133f7315fb6965450c70990/skills/pnpm)         | `0ecc25a6dcc805074133f7315fb6965450c70990` | [MIT](UPSTREAM-LICENSE-antfu.md) |
| tsdown                  | ESMライブラリのビルド・型宣言・exports。公式配布元を採用      | [rolldown/tsdown](https://github.com/rolldown/tsdown/tree/1a93eadfa26388a6be7f7bd1a5d0f87a03eccb58/skills/tsdown) | `1a93eadfa26388a6be7f7bd1a5d0f87a03eccb58` | [MIT](UPSTREAM-LICENSE-tsdown)   |
| document-entity-schemas | 既存のリポジトリ専用Skill。スキーマと公開ドキュメントの整合性 | リポジトリ内で管理                                                                                                | Git履歴を参照                              | リポジトリのLICENSE              |

2026-12-02に [skills.sh](https://skills.sh/) と配布元を調査しました。
antfu/skills は調査時6,111 starsで、同ディレクトリではVitest約50.2K、pnpm約23.6K installsでした。
人気だけでなく、現在の `package.json` のツールと資料の対象バージョンを照合しています。
各 `GENERATION.md` は、配布元が生成に使用した元資料のリビジョンを記録したものです。
配布元コミットの記録とは区別してください。

## 今回取り込まなかったもの

- React / Next.js / Cloudflare / ブラウザ操作: このリポジトリに対象アプリがありません。
- [Effect公式 effect-ts](https://github.com/Effect-TS/skills/tree/155c50c911f9c99c294ef8a4461981c5bbe6453e/skills/effect-ts):
  初期導入用で `effect@latest` の追加を案内します。既存のv4アダプターには不要なため、
  インストール済みパッケージのガイドを読む手順だけを `AGENTS.md` に記載しました。
- Effect v3→v4 / tsup→tsdown の移行Skill: どちらも移行済みで、通常の開発には不要です。
- 汎用の設計・PR・リリースSkill: 既存の設計と `CONTRIBUTING.md` のChangesets手順を優先します。

## 更新手順

1. 配布元の新しいコミット、Skill本文、参照資料、ライセンスを確認する。
2. 一時ディレクトリへ対象Skillのディレクトリ全体を取得し、現在の内容と比較する。
   `SKILL.md` だけでなく `references/` などの同梱資料も含める。
3. リポジトリのバージョンと合う更新だけを反映し、上表の固定コミットとライセンスを更新する。
4. 相対リンク、frontmatter、差分を検証する。実行可能なスクリプトや外部への指示が
   新しく入っていないか確認し、コード例を自動実行しない。

取り込み時のローカル変更: tsdownの未導入の移行Skillへの相対リンクだけを、
同じ固定コミットのGitHub URLへ変更しています。また、末尾空白とファイル末尾の余分な空行を除去しています。内容はそれ以外変更していません。
Skillのみの変更は公開パッケージに含まれないためChangesetは不要です。
