# @utakatakyosui/btsu

持ち物管理アプリ向けのエンティティ型、Zod スキーマ、ファクトリ、在庫操作、検索、永続化を提供します。

```sh
pnpm add @utakatakyosui/btsu
```

```ts
import { createItem, defaultContext } from "@utakatakyosui/btsu/models";

const item = createItem({ name: "牛乳" }, defaultContext);
```

[使い方と関連パッケージ](https://github.com/UtakataKyosui/entities-models#readme)

[エンティティ定義と OpenAPI・Drizzle の連携](https://github.com/UtakataKyosui/entities-models#エンティティ定義と既存スキーマの連携)
