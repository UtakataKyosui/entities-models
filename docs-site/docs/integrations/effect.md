---

title: Effect v4 でドメイン操作と保存を合成する
description: Result を Effect に変換し、ドメインエラーと保存時の失敗を扱う。
---

[アプリへの組み込み](/integrations)

このページでは [btsu](/btsu) の `Item` の登録処理を Effect で組み立てます。例では `@utakatakyosui/btsu` も使います。

Effect を使うサービスでは、`@utakatakyosui/utils-effect` と peer dependency の `effect` を追加します。

```sh
pnpm add @utakatakyosui/utils-effect 'effect@^4.1.7'
```

`toEffect` は `Result` の成功値とドメインエラーを Effect の成功・失敗チャネルに移します。`persistEffect` は Effect の実行時に保存関数を呼びます。保存関数が拒否した Promise は `SEND_FAILED` になり、`parse` を指定すれば保存結果も検証できます。

```ts
import { Effect } from "effect";
import { persistEffect, toEffect } from "@utakatakyosui/utils-effect";
import {
  createItem,
  defaultContext,
  type Item,
  parseItem,
} from "@utakatakyosui/btsu/models";

export function registerItem(name: string, save: (item: Item) => Promise<unknown>) {
  return Effect.gen(function* () {
    return yield* persistEffect(
      createItem({ name }, defaultContext),
      save,
      { parse: parseItem },
    );
  });
}

export function readStoredItem(json: unknown) {
  return toEffect(parseItem(json));
}
```

`Effect.gen` の内側で `createItem` を呼ぶので、時計と ID の取得も実行時に行われます。保存関数は保存後のモデルと同じ形のデータを返すようにし、ORM の行は先に変換します。Route Handler など実行境界で `Effect.runPromise` を呼べます。ドメインエラーに応じて HTTP 応答を変える場合は、Promise に変換する前に Effect の失敗チャネルを処理します。[アダプターの README](https://github.com/UtakataKyosui/entities-models/tree/main/packages/utils-effect#readme) · [Effect の実行](https://effect.website/docs/getting-started/running-effects/)

保存関数で DB の行を変換する方法は [TypeScript ORM](/integrations/orm) のガイドを参照してください。
