# @utakatakyosui/utils-effect

`@utakatakyosui/btsu` と `@utakatakyosui/huku` の `Result` を Effect v4 と組み合わせるための共通パッケージです。`@utakatakyosui/btsu-effect` から移行する場合は、依存関係と import 元を `@utakatakyosui/utils-effect` に変更してください。

共通の `Result` と永続化は `@utakatakyosui/utils-core` を利用します。`@utakatakyosui/btsu` のインストールは不要です。

```sh
pnpm add @utakatakyosui/utils-effect 'effect@^4.1.7'
```

下の服の例では `@utakatakyosui/huku` も追加してください。

```ts
import {
  createGarment,
  defaultContext,
  parseGarment,
} from "@utakatakyosui/huku";
import { persistEffect, toEffect } from "@utakatakyosui/utils-effect";
import { Effect } from "effect";

const created = createGarment(
  { name: "白いシャツ", category: "トップス" },
  defaultContext,
);
const name = toEffect(created).pipe(Effect.map((garment) => garment.name));

const saved = persistEffect(
  created,
  async (garment) => {
    const response = await fetch("/api/garments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(garment),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.json();
  },
  { parse: parseGarment },
);

console.log(await Effect.runPromise(name));
console.log(await Effect.runPromise(saved));
```

`persistEffect` は Effect を実行したときに送信します。作成・送信・レスポンス検証の失敗は Effect のエラーチャネルに入ります。`toEffectResult` と `fromEffectResult` で `effect/Result` とも相互変換できます。

## ライセンス

[MIT](https://github.com/UtakataKyosui/entities-models/blob/main/LICENSE)
