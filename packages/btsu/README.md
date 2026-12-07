# @utakatakyosui/btsu

持ち物（物理的な所有物）を管理するアプリ向けの、データモデルと基本ロジックの TypeScript パッケージです。名前は「物（butsu）」を短くしたものです。

- 純粋関数のみで書かれており、I/O はありません。永続化は `Repository` インターフェースを通します。
- 時刻と ID の生成は外部から注入します（`Clock` / `IdGenerator`）。
- 失敗は例外ではなく `Result` 型で返します。
- ESM のみで配布し、型定義を同梱しています。Node.js 22 以上が必要です。

## 公開 API

| import 元                                            | 内容                                                                    |
| ---------------------------------------------------- | ----------------------------------------------------------------------- |
| `@utakatakyosui/btsu` / `@utakatakyosui/btsu/models` | 型、Zod スキーマ、ファクトリ、検証、互換用の共通ヘルパー                |
| `@utakatakyosui/btsu/core`                           | 在庫・貸出操作、検索・集計、カテゴリ / 場所のツリー、リポジトリ、永続化 |

共通ヘルパーを直接使う場合は `@utakatakyosui/utils-core` を利用してください。`btsu` からの再エクスポートは互換性のために維持しています。

## インストール

```sh
# モデルとコア
pnpm add @utakatakyosui/btsu

# Effect 連携も使う場合
pnpm add @utakatakyosui/btsu @utakatakyosui/utils-effect 'effect@^4.1.7'
```

旧 `entities-models` から移行する場合、モデルの import 元を `@utakatakyosui/btsu/models`、`entities-models/core` を `@utakatakyosui/btsu/core`、`entities-models/effect` を `@utakatakyosui/utils-effect` に変更してください。`@utakatakyosui/btsu-effect` を使っている場合は、依存関係と import 元を `@utakatakyosui/utils-effect` に変更してください。関数名と呼び出し方は同じです。

## エンティティ定義と既存スキーマの連携

`@utakatakyosui/btsu/models` は各エンティティの TypeScript 型、Zod スキーマ、検証関数を公開しています。項目ごとの型・必須項目・制約は、下表のスキーマ定義を参照してください。

| エンティティ    | Zod スキーマ                                                                                                             | 検証関数             |
| --------------- | ------------------------------------------------------------------------------------------------------------------------ | -------------------- |
| `Item`          | [`ItemSchema`](https://github.com/UtakataKyosui/entities-models/blob/main/packages/btsu/src/models/item.ts)              | `parseItem`          |
| `Category`      | [`CategorySchema`](https://github.com/UtakataKyosui/entities-models/blob/main/packages/btsu/src/models/category.ts)      | `parseCategory`      |
| `Location`      | [`LocationSchema`](https://github.com/UtakataKyosui/entities-models/blob/main/packages/btsu/src/models/location.ts)      | `parseLocation`      |
| `Tag`           | [`TagSchema`](https://github.com/UtakataKyosui/entities-models/blob/main/packages/btsu/src/models/tag.ts)                | `parseTag`           |
| `Loan`          | [`LoanSchema`](https://github.com/UtakataKyosui/entities-models/blob/main/packages/btsu/src/models/loan.ts)              | `parseLoan`          |
| `StockMovement` | [`StockMovementSchema`](https://github.com/UtakataKyosui/entities-models/blob/main/packages/btsu/src/models/movement.ts) | `parseStockMovement` |

### OpenAPI (`openapi.yaml` など)

既存の OpenAPI 定義はそのまま使えます。リクエスト・レスポンスの項目名や型が異なる場合は、API の入出力をアプリ側で変換してください。たとえば取得レスポンスは、`created_at` を `createdAt` に変換してから `parseItem` に渡します。作成リクエストは `createItem` の入力にマッピングすると、ID とタイムスタンプをファクトリで生成できます。

`Item` をそのまま JSON で返す場合は、`components.schemas` の定義を `ItemSchema` に合わせます。必須項目は `id`、`name`、`tagIds`、`quantity`、`status`、`createdAt`、`updatedAt` です。ID は空でない文字列で、`tagIds` は重複のない配列です。タイムスタンプは UTC の `Z` 終端でミリ秒 3 桁、任意項目が未設定ならキーを省略します。共通の形式は「規約」も参照してください。[OpenAPI 仕様](https://spec.openapis.org/oas/v3.1.0#components-object)

### Drizzle ORM

既存のテーブル定義とマイグレーションを使い、アプリ側で Drizzle の行とエンティティを相互に変換します。たとえば、読み込み時に `Date` 型の `createdAt`・`updatedAt` は `toISOString()` で変換し、未設定の任意項目を表す SQL `NULL` はキーを省略してから `parseItem` に渡します。保存時はテーブルの列型に合わせて変換します。検証に成功したエンティティは、ブランド付きの ID 型を持ちます。[Drizzle のテーブル定義](https://orm.drizzle.team/docs/sql-schema-declaration)

`commitChange` を使う場合は、Drizzle で `Repository` を実装して `InventoryStore` を組み立てます。トランザクションをサポートするドライバーでは、`InventoryStore.transaction` を `db.transaction` に接続し、コールバック内の各リポジトリが同じ `tx` を使うようにします。「リポジトリ」の例も参照してください。[Drizzle のトランザクション](https://orm.drizzle.team/docs/transactions)

## 使い方

- [作成・パース・Result](#utakatakyosuibtsumodels-作成パースresult)
- [在庫操作と永続化](#utakatakyosuibtsucore-在庫操作と永続化)
- [検索・並べ替え・集計](#utakatakyosuibtsucore-検索並べ替え集計)
- [カテゴリ / 場所のツリー](#utakatakyosuibtsucore-カテゴリ--場所のツリー)
- [リポジトリ](#utakatakyosuibtsucore-リポジトリ)
- [Result ヘルパー](#utakatakyosuibtsumodels-result-ヘルパー)
- [API への送信](#utakatakyosuibtsucore-api-への送信persist)
- [Effect との連携](#effect-との連携)

### @utakatakyosui/btsu/models: 作成・パース・Result

```ts
import {
  createItem,
  defaultContext,
  parseItem,
} from "@utakatakyosui/btsu/models";

// defaultContext は実時刻（toISOString）と crypto.randomUUID() を使う
const created = createItem(
  {
    name: "単3電池",
    quantity: 8,
    unit: "本",
    minQuantity: 4,
    purchase: { date: "2026-01-15", price: { amount: 980, currency: "JPY" } },
  },
  defaultContext,
);

if (created.ok) {
  console.log(created.value.id, created.value.status); // "<uuid>" "active"
} else {
  console.error(created.error.code, created.error.message); // "VALIDATION_FAILED" ...
}

// 信頼できない入力（JSON など）は parseXxx で検証する
const parsed = parseItem(JSON.parse('{"name":"no id"}'));
if (!parsed.ok) {
  console.log(parsed.error.code); // "VALIDATION_FAILED"
}
```

既存のタグは `updateTag` で名前と色を更新できます。`id` と `createdAt` は変わらず、`updatedAt` だけが注入した時計の時刻になります。`color: null` で色を解除し、省略した項目は現在の値のままです。アイテムは `tagIds` でタグを参照するので、改名・再配色で `Item.tagIds` を書き換える必要はありません。空の名前や `#RRGGBB` 以外の色は `VALIDATION_FAILED` を返し、元のタグは変わりません。

```ts
import {
  createTag,
  defaultContext,
  updateTag,
} from "@utakatakyosui/btsu/models";

const tag = createTag({ name: "防災用品", color: "#336699" }, defaultContext);
if (!tag.ok) throw new Error(tag.error.message);

const renamed = updateTag(tag.value, { name: "非常用" }, defaultContext);
const plain = updateTag(tag.value, { color: null }, defaultContext); // 色を解除
```

### @utakatakyosui/btsu/core: 在庫操作と永続化

在庫操作は `Result<StockChange>`（更新後の `item` と履歴イベント `movement`）を返します。貸出・返却は `loan` も含む `Result<LoanChange>` を返します。`commitChange` でまとめてストアに保存します。

```ts
import {
  commitChange,
  consume,
  createInMemoryStore,
  historyOf,
  lendItem,
  restock,
  returnItem,
} from "@utakatakyosui/btsu/core";
import {
  createItem,
  fixedClock,
  type OpContext,
  sequentialIdGenerator,
} from "@utakatakyosui/btsu/models";

// テストでは固定時刻と連番 ID を注入できる
const ctx: OpContext = {
  clock: fixedClock("2026-01-01T00:00:00.000Z"),
  ids: sequentialIdGenerator("demo"),
};
const store = createInMemoryStore();

const created = createItem({ name: "マグカップ", quantity: 2 }, ctx);
if (!created.ok) throw new Error(created.error.message);
await store.items.save(created.value);

const restocked = restock(created.value, { amount: 3 }, ctx);
if (!restocked.ok) throw new Error(restocked.error.message);
await commitChange(store, restocked.value);

const consumed = consume(restocked.value.item, { amount: 10 }, ctx);
if (!consumed.ok) {
  console.log(consumed.error.code); // "INSUFFICIENT_QUANTITY"
}

const lent = lendItem(restocked.value.item, { borrower: "Alice" }, ctx);
if (!lent.ok) throw new Error(lent.error.message);
await commitChange(store, lent.value); // item → movement → loan の順に保存

const returned = returnItem(lent.value.item, lent.value.loan, {}, ctx);
if (!returned.ok) throw new Error(returned.error.message);
await commitChange(store, returned.value);

const history = await historyOf(store, created.value.id);
console.log(history.map((m) => m.type)); // ["quantity_changed", "status_changed", "status_changed"]
```

ほかに `adjustQuantity` / `setQuantity` / `moveItem` / `changeStatus` / `disposeItem` があります。

### @utakatakyosui/btsu/core: 検索・並べ替え・集計

```ts
import {
  expiringWithin,
  filterItems,
  groupByStatus,
  lowStock,
  searchItems,
  sortItems,
} from "@utakatakyosui/btsu/core";
import type { Item } from "@utakatakyosui/btsu/models";

declare const items: readonly Item[];

const active = filterItems(items, { status: "active", minQuantity: 1 });
const hits = searchItems(items, "電池 単3"); // 空白区切りの全語を含む（NFKC + 小文字化）
const sorted = sortItems(items, "name", "asc");
const byStatus = groupByStatus(items); // Record<ItemStatus, Item[]>（全ステータスのキーあり）
const low = lowStock(items, 2); // minQuantity がない品目は閾値 2 を使う
const soon = expiringWithin(items, 7, new Date().toISOString());
console.log(
  active.length,
  hits.length,
  sorted.length,
  byStatus.lent.length,
  low,
  soon,
);
```

### @utakatakyosui/btsu/core: カテゴリ / 場所のツリー

```ts
import {
  buildTree,
  filterItems,
  getDescendantIds,
  getPath,
} from "@utakatakyosui/btsu/core";
import {
  createCategory,
  defaultContext,
  type Item,
} from "@utakatakyosui/btsu/models";

const kitchen = createCategory({ name: "キッチン" }, defaultContext);
if (!kitchen.ok) throw new Error(kitchen.error.message);
const tableware = createCategory(
  { name: "食器", parentId: kitchen.value.id },
  defaultContext,
);
if (!tableware.ok) throw new Error(tableware.error.message);
const categories = [kitchen.value, tableware.value];

const tree = buildTree(categories); // [{ node: キッチン, children: [{ node: 食器, children: [] }] }]
const path = getPath(categories, tableware.value.id).map((c) => c.name); // ["キッチン", "食器"]

// categoryIds は完全一致。サブカテゴリも含めるなら getDescendantIds で展開する
declare const items: readonly Item[];
const inKitchen = filterItems(items, {
  categoryIds: [
    kitchen.value.id,
    ...getDescendantIds(categories, kitchen.value.id),
  ],
});
console.log(tree, path, inKitchen);
```

### @utakatakyosui/btsu/core: リポジトリ

`Repository<T, Id>` は `get` / `list` / `save`（upsert）/ `delete` を持つ非同期インターフェースです。`createInMemoryStore` はその Map 実装で、IndexedDB やサーバーに保存したい場合は同じインターフェースを実装して `InventoryStore` を組み立てます。

`InventoryStore` には任意で `transaction(fn)` を持たせられます。あると `commitChange` は書き込みをすべて `store.transaction((tx) => ...)` の中で `tx` に対して行い、途中で失敗すればまとめてロールバックされます。`fn` が受け取る `tx` は、書き込みをそのトランザクションに流すストアです。`createInMemoryStore` はスナップショットと復元でこれを実装しています。

```ts
// DB のトランザクション API に合わせた例（storeFor は自前の関数）
const store: InventoryStore = {
  ...storeFor(db),
  transaction: (fn) => db.transaction((trx) => fn(storeFor(trx))),
};
```

```ts
import { createInMemoryStore, getOrError } from "@utakatakyosui/btsu/core";
import { asItemId } from "@utakatakyosui/btsu/models";

const store = createInMemoryStore();
const found = await getOrError(store.items, asItemId("missing"), "Item");
if (!found.ok) {
  console.log(found.error.code); // "NOT_FOUND"
}
```

### @utakatakyosui/btsu/models: Result ヘルパー

`Result` は `{ ok: true, value } | { ok: false, error }` というただのオブジェクトです。ランタイム依存はなく、そのまま JSON にできます。よく使う操作だけ小さなヘルパーを用意しています。

```ts
import {
  andThen,
  defaultContext,
  fromPromise,
  map,
  parseItem,
  sendFailed,
  unwrapOr,
} from "@utakatakyosui/btsu/models";
import { consume } from "@utakatakyosui/btsu/core";

const name = map(parseItem(json), (item) => item.name); // Result<string>
const label = unwrapOr(name, "(不明)"); // string
const next = andThen(parseItem(json), (item) =>
  consume(item, { amount: 1 }, defaultContext),
);

// reject を Result に変換する（mapError を省略すると error は unknown）
const r = await fromPromise(
  fetch(url).then((res) => res.json()),
  sendFailed,
);
```

### @utakatakyosui/btsu/core: API への送信（persist）

ファクトリと在庫操作は純粋な同期関数のままにして、I/O は `persist` に渡す `send` 関数で行います。`persist` は axios や fetch に依存しません。

- `result` が失敗ならそのまま返し、`send` は呼びません。
- `send` が throw / reject すると `SEND_FAILED` になります。元のエラーは `error.details.cause` に入ります。
- `parse`（`parseItem` など）を渡すとレスポンスを検証し、不正なら `VALIDATION_FAILED` を返します。
- `send` の失敗で Promise が reject されることはありません（`parse` が例外を投げた場合はそのまま reject されます。`parseItem` などは例外を投げません）。

```ts
import axios from "axios";
import {
  createItem,
  defaultContext,
  parseItem,
} from "@utakatakyosui/btsu/models";
import { persist } from "@utakatakyosui/btsu/core";

const saved = await persist(
  createItem({ name: "牛乳", quantity: 2, unit: "本" }, defaultContext),
  (item) => axios.post("/api/items", item).then((r) => r.data),
  { parse: parseItem },
);

if (saved.ok) {
  console.log(saved.value.id); // サーバーが返した Item（検証済み）
} else {
  console.error(saved.error.code); // "VALIDATION_FAILED" | "SEND_FAILED"
}
```

### Effect との連携

`@utakatakyosui/utils-effect` の peer dependency は `effect`（`^4.1.7`）です。共通アダプターの詳細と服の例は [utils-effect の README](https://github.com/UtakataKyosui/entities-models/tree/main/packages/utils-effect#readme) を参照してください。

```ts
import axios from "axios";
import { Effect } from "effect";
import {
  createItem,
  defaultContext,
  parseItem,
} from "@utakatakyosui/btsu/models";
import {
  fromEffectResult,
  persistEffect,
  toEffect,
  toEffectResult,
} from "@utakatakyosui/utils-effect";

// Result → Effect<T, DomainError>
const program = Effect.gen(function* () {
  const item = yield* toEffect(createItem({ name: "牛乳" }, defaultContext));
  return item.id;
});

// persist の Effect 版（実行するまで send は呼ばれない）
const saved = persistEffect(
  createItem({ name: "牛乳" }, defaultContext),
  (item) => axios.post("/api/items", item).then((r) => r.data),
  { parse: parseItem },
);
await Effect.runPromise(saved);

// effect/Result との相互変換
const er = toEffectResult(parseItem(json)); // Result.Result<Item, DomainError>
const back = fromEffectResult(er); // { ok, value } | { ok, error }
```

### 他の Result ライブラリへの変換

Result ライブラリには依存していません。変換は 1 行で書けます。

```ts
// neverthrow
import { err, ok } from "neverthrow";
const nt = result.ok ? ok(result.value) : err(result.error);

// byethrow (@praha/byethrow)
import { Result } from "@praha/byethrow";
const bt = result.ok ? Result.succeed(result.value) : Result.fail(result.error);
```

## 規約

- **ブランド型 ID**: `ItemId` / `CategoryId` / `LocationId` / `TagId` / `LoanId` / `MovementId` は zod の brand 付き文字列です。素の `string` は代入できません。スキーマで検証するか、`asItemId()` などの（検証しない）キャストを使います。
- **ISO タイムスタンプ**: `Timestamp` は `Date.prototype.toISOString()` 形式（UTC、`Z`、ミリ秒 3 桁）の文字列です。日付のみの項目（`expiresAt`、購入日）は `YYYY-MM-DD` です。
- **Money**: `{ amount, currency }`。`amount` は最小通貨単位の 0 以上の整数（JPY なら円、USD ならセント）、`currency` は ISO 4217 コードです。
- **注入される依存**: 時刻と ID は `OpContext`（`{ clock, ids }`）経由で渡します。本番では `defaultContext`、テストでは `fixedClock()` / `sequentialIdGenerator()` を使います。
- **Result**: 業務エラーは例外にせず `{ ok: true, value } | { ok: false, error: DomainError }` で返します。`error.code` は `VALIDATION_FAILED`、`INSUFFICIENT_QUANTITY`、`INVALID_TRANSITION` などです。
- **イミュータブル**: 関数は入力を変更せず、新しいオブジェクトを返します。型はすべて readonly です。

## 注意点

- **`commitChange` のロールバックは `store.transaction` があるときだけです。** item → movement → loan の順に 1 件ずつ保存します。`transaction` がない独自ストアでは、途中で失敗してもそれまでの書き込みはロールバックされません。`createInMemoryStore` の `transaction` はストア全体のスナップショットを戻すだけなので、実行中にほかの処理が書いた内容も失敗時に巻き戻ります。
- **貸出中の品目に `disposeItem` を呼ぶと `INVALID_TRANSITION` になります。** 先に `returnItem` で返却してください。
- **`createItem` で `status: "lent"` は指定できません。** 貸出中の品目には未返却の `Loan` が必要なので、`status: "lent"` を渡すと `VALIDATION_FAILED` を返します。品目を `active` で作成し、`lendItem` で貸し出してください。保存済みのデータを読み込む `parseItem` は、`Loan` のない `lent` の品目もこれまでどおり受け付けます。
- **小数の数量は丸めません。** `0.1 + 0.2` のような浮動小数点誤差はそのまま残ります。
- **ツリー関数に素の文字列リテラルの ID を渡すと型推論に失敗します。** `getDescendantIds(nodes, "c1")` のような呼び出しは通りません。`CategoryId` / `LocationId` などのブランド型 ID（`asCategoryId("c1")` など）を渡してください。
- **`filterItems` の `categoryIds` は完全一致です。** サブカテゴリを含めるなら `getDescendantIds` で展開してから渡します（上の例を参照）。
- **実行時に凍結されるのは一部のオブジェクトだけです。** 型はすべて readonly です。スキーマ / `createXxx` / `parseXxx` / `updateItem` の出力は zod の `.readonly()` により `Object.freeze` されており、変更すると strict mode では例外になります。一方、在庫操作（`restock` など）が返す `item` / `movement` や、リポジトリが返すコピーは凍結されていないことがあります。実行時の凍結を前提にせず、型の readonly に従ってください。

## Valibot で使う

`@utakatakyosui/btsu/valibot` に、このパッケージの公開スキーマの Valibot 版（`ItemSchema`・`CategorySchema`・`LocationSchema`・`TagSchema`・`LoanSchema`・`StockMovementSchema` と各 ID スキーマ）があります。Zod 版と同じ入力を受け付け、同じ出力型（ブランド型を含む）を返し、出力を凍結します。`parseWith` に渡すと `Result` で検証できます。

```ts
import { parseWith } from "@utakatakyosui/utils-core";
import { ItemSchema } from "@utakatakyosui/btsu/valibot";

const item = parseWith(ItemSchema, JSON.parse(stored));
```

`valibot`（`^1.5.0`）は任意の peer dependency です。使う場合だけインストールしてください。Zod 版のスキーマと関数は従来どおり使えます。

## ライセンス

[MIT](https://github.com/UtakataKyosui/entities-models/blob/main/LICENSE)

開発・リリースの手順は [CONTRIBUTING.md](https://github.com/UtakataKyosui/entities-models/blob/main/CONTRIBUTING.md) を参照してください。
