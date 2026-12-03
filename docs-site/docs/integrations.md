---

title: アプリへの組み込み
description: React、Next.js、TanStack Query、TypeScript ORM、Effect v4 で entities-models を使う。
---

[btsu](/btsu) の `Item` を登録し、一覧に反映する例です。例で使うモデルは `pnpm add @utakatakyosui/btsu` で追加します。ほかのパッケージでも、外部データを `parseXxx` で検証し、作成や変更には対応するドメイン関数を使います。

| ガイド | 扱う内容 |
| --- | --- |
| [React](/integrations/react) | フォーム入力、一覧表示、取得済みデータの絞り込み |
| [Next.js](/integrations/nextjs) | サーバーでの入力検証、認証・認可、ドメイン操作の呼び出し |
| [TanStack Query](/integrations/tanstack-query) | API 応答の検証、保存後のキャッシュ更新と再取得 |
| [TypeScript ORM](/integrations/orm) | Drizzle ORM・Prisma とモデルの変換、トランザクション |
| [Effect v4](/integrations/effect) | ドメインの `Result` と保存処理の合成 |

登録から一覧の反映までを追う場合は、Next.js で入力を受け取り、ORM で保存し、TanStack Query でデータを再取得して React で表示します。保存後に一覧の取得が失敗した場合の動きは [保存とキャッシュの貸出デモ](/saving) で試せます。
