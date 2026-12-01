# @utakatakyosui/huku-effect

`@utakatakyosui/huku` の `Result` を Effect v4 と組み合わせるためのパッケージです。`toEffect`、`toEffectResult`、`fromEffectResult`、`persistEffect` は、`@utakatakyosui/btsu-effect` と同じ実装を使います。

```sh
pnpm add @utakatakyosui/huku @utakatakyosui/huku-effect 'effect@^4.1.7'
```

```ts
import {
  createGarment,
  defaultContext,
  parseGarment,
} from "@utakatakyosui/huku";
import { persistEffect, toEffect } from "@utakatakyosui/huku-effect";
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
