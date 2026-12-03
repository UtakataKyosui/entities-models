---

title: TypeScript ORM で DB の行を変換する
description: Drizzle ORM と Prisma でデータベースの行をドメインモデルに対応づける。
---

[アプリへの組み込み](/integrations)

このページでは [btsu](/btsu) の `Item` とデータベースの列を相互に変換します。コード例では `drizzle-orm` で定義したテーブルと `@utakatakyosui/btsu` を使います。

DB の列名と型はリポジトリで変換します。次は、登録例で使う最小限の列と `notes` を持つ Drizzle ORM（PostgreSQL）のマッパーです。アプリの `items` テーブルでは、`label` がモデルの `name`、`createdAt` と `updatedAt` が `timestamp({ withTimezone: true, mode: "date" })`、`notes` が nullable のテキスト列で、`tagIds` は文字列の配列として読み書きできる前提です。

```ts
import { type Item, parseItem } from "@utakatakyosui/btsu/models";
import { items } from "./schema";

export function fromRow(row: typeof items.$inferSelect) {
  return parseItem({
    id: row.id,
    name: row.label,
    quantity: row.quantity,
    status: row.status,
    tagIds: row.tagIds,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    ...(row.notes === null ? {} : { notes: row.notes }),
  });
}

export function toRow(item: Item) {
  return {
    id: item.id,
    label: item.name,
    quantity: item.quantity,
    status: item.status,
    tagIds: [...item.tagIds],
    createdAt: new Date(item.createdAt),
    updatedAt: new Date(item.updatedAt),
    notes: item.notes ?? null,
  } satisfies typeof items.$inferInsert;
}
```

登録時は `toRow` で作った列とアプリの所有者 ID を書き込み、PostgreSQL なら `returning()` で受け取った行を `fromRow` に渡します。`fromRow` のエラーは保存済みデータの不整合として扱います。ほかの任意フィールドも保存する場合は、DB との変換を両方向に追加してください。

`parseItem` に渡すデータでは、値がない任意フィールドのキーを省略します。たとえば `updateItem(item, { notes: null }, ctx)` はモデルから `notes` を取り除き、その結果を保存するときに `notes: null` を書いて列を解除します。パッチの `notes` を省略した場合は、ドメイン操作が現在の値を引き継ぎます。

Prisma でも、生成された行の型で同じ変換を行えます。`DateTime` の `Date` は `toISOString()` で UTC・ミリ秒付きの時刻に変換します。一方、賞味期限や予定日などの日付だけの列は `YYYY-MM-DD` に対応づけます。タグを関連テーブルで管理する場合は、関連を取得して `tagIds` を組み立てます。貸出で品目・貸出記録・履歴を同時に更新する場合は、最新状態の読み取りと競合対策を含めて一つのトランザクションに入れます。[Drizzle の PostgreSQL 列型](https://orm.drizzle.team/docs/column-types) · [Prisma のフィールド型](https://www.prisma.io/docs/orm/prisma-client/special-fields-and-types) · [保存とキャッシュ](/saving)

登録処理からリポジトリを呼び出す例は [Next.js](/integrations/nextjs) を参照してください。
