# @utakatakyosui/utils-core

各ドメインパッケージで共有する TypeScript の基盤です。`@utakatakyosui/btsu` には依存しません。

```sh
pnpm add @utakatakyosui/utils-core
```

```ts
import {
  ok,
  parseWith,
  persist,
  TimestampSchema,
} from "@utakatakyosui/utils-core";

const parsed = parseWith(TimestampSchema, "2026-01-01T00:00:00.000Z");
const saved = await persist(ok({ name: "Example" }), async (value) => value);
```

- `Result` とヘルパー、`DomainError` / `domainError` / `sendFailed`
- `Clock` / `IdGenerator` / `OpContext` と本番用・テスト用の実装
- 日時・金額・属性の共通スキーマ、`parseWith`、`parseWithAsync`、`dropUndefined`
- `Send` / `PersistOptions` / `persist`
- `Repository` / `createInMemoryRepository` / `getOrError`
- `SnapshotRepository` / `createSnapshotRepository`（インメモリのトランザクション用。`snapshot()` が返す関数で状態を復元）

`DomainErrorCode` は既存APIとの互換性のため在庫操作のコードも含みます。共通処理は `VALIDATION_FAILED`、`NOT_FOUND`、`SEND_FAILED` を生成します。

`btsu/models` と `btsu/core` から利用していた共通APIは引き続き再エクスポートされます。`huku`・`kurashi`・`shishutsu`・`utils-effect` は直接このパッケージを利用するため、それらをインストールしても `btsu` は追加されません。

## Valibot などのスキーマで検証する

`parseWith` には Zod に加えて、Valibot や ArkType などの [Standard Schema v1](https://standardschema.dev/) 対応スキーマを渡せます。`Result` の成功値には変換後の型が推論され、検証に失敗すると `error.code` は `VALIDATION_FAILED`、`error.details?.issues` にはバリデータが返した問題の一覧が入ります。

```ts
import { parseWith } from "@utakatakyosui/utils-core";
import * as v from "valibot";

const QuantitySchema = v.pipe(v.string(), v.trim(), v.toNumber());
const quantity = parseWith(QuantitySchema, " 8 "); // Result<number>
```

非同期のスキーマには `await parseWithAsync(schema, input)` を使います。組み込みのエンティティスキーマも Standard Schema v1 を受け付けるツールに渡せます。

## ライセンス

[MIT](https://github.com/UtakataKyosui/entities-models/blob/main/LICENSE)
