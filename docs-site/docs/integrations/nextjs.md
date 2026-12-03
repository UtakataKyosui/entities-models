---

title: Next.js App Router で作成と保存を行う
description: Route Handler で入力を検証し、ドメイン操作の結果をリポジトリに保存する。
---

[アプリへの組み込み](/integrations)

このページでは [btsu](/btsu) の `createItem` で持ち物を登録します。例では `@utakatakyosui/btsu` を使います。

Server Component で読み取るだけの画面なら、サーバー側のリポジトリを直接呼べます。フォームや Query hooks を使う部分は `'use client'` の境界に置き、必要な値をシリアライズ可能な props で渡します。サーバーで使う DB クライアントや認証処理はサーバー側のモジュールに置きます。[Server Components と Client Components](https://nextjs.org/docs/app/getting-started/server-and-client-components)

以下は、`POST /api/items` が `{ name }` を受け取り、保存済みの `Item` を JSON で返す例です。`insertItemForUser` と `requireUser` はアプリ側で実装する関数です。前者は認可されたユーザーの範囲に書き込み、保存した行から復元した `Item` を返します。後者はアプリの認証方式に合わせて未認証のリクエストを処理します。

```ts
// app/api/items/route.ts
import { createItem, defaultContext } from "@utakatakyosui/btsu/models";
import { requireUser } from "@/server/auth";
import { insertItemForUser } from "@/server/items";

export async function POST(request: Request) {
  const user = await requireUser();
  const body: unknown = await request.json().catch(() => null);
  if (
    typeof body !== "object" || body === null || !("name" in body) ||
    typeof body.name !== "string"
  ) {
    return Response.json({ message: "名前を入力してください" }, { status: 400 });
  }

  const created = createItem({ name: body.name }, defaultContext);
  if (!created.ok) {
    return Response.json(
      { code: created.error.code, message: created.error.message },
      { status: 422 },
    );
  }

  const saved = await insertItemForUser(user.id, created.value);
  return Response.json(saved, { status: 201 });
}
```

作成時の ID と時刻はここで生成します。既存のデータを読み込むときは `parseItem`、説明や名前を変更するときは `updateItem`、数量や貸出状態を変更するときは対応する `core` の操作を使います。画面のフォームからだけ書き込む場合は Server Action でも同じ流れを使えます。[Next.js の更新処理](https://nextjs.org/docs/app/getting-started/mutating-data)

リポジトリの行変換は [TypeScript ORM](/integrations/orm)、API を呼ぶクライアントは [TanStack Query](/integrations/tanstack-query) のガイドを参照してください。
