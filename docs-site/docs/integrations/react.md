---

title: React で表示とフォームを組み立てる
description: 読み取り専用のモデルを表示し、フォーム入力と一覧の絞り込みを扱う。
---

[アプリへの組み込み](/integrations)

このページでは [btsu](/btsu) の `Item` を表示します。例では `@utakatakyosui/btsu` を使います。

登録前のフォーム値は `name` などの入力値として state に持たせます。登録済みの `Item` は読み取り専用です。手元にある一覧の絞り込みは `filterItems` で描画時に計算できます。件数が多く、ページ分割して取得する一覧は、全件に効くようにサーバーで絞り込みます。

```tsx
import { useState } from "react";
import { filterItems } from "@utakatakyosui/btsu/core";
import type { Item } from "@utakatakyosui/btsu/models";

export function ItemList({ items }: { items: readonly Item[] }) {
  const [activeOnly, setActiveOnly] = useState(false);
  const visible = activeOnly ? filterItems(items, { status: "active" }) : items;

  return (
    <>
      <label>
        <input
          type="checkbox"
          checked={activeOnly}
          onChange={(event) => setActiveOnly(event.currentTarget.checked)}
        />
        使用中の持ち物のみ
      </label>
      <ul>
        {visible.map((item) => <li key={item.id}>{item.name}</li>)}
      </ul>
    </>
  );
}
```

ローカルだけで完結する画面では、登録イベントで `createItem` を呼び、成功した値だけを `setItems((current) => [...current, result.value])` で追加できます。`createItem` は注入された時計と ID 生成器を呼ぶので、レンダー中の計算から外します。サーバーに保存する構成では、フォームから入力を送り、保存済みのモデルを受け取ります。[React の state 更新](https://react.dev/learn/updating-objects-in-state)

サーバーへの登録は [Next.js](/integrations/nextjs)、取得済みデータのキャッシュは [TanStack Query](/integrations/tanstack-query) のガイドを参照してください。
