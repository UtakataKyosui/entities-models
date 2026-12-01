# entities-models

持ち物（物理的な所有物）を管理するアプリ向けの、データモデルと基本ロジックの TypeScript パッケージ群です。

- 純粋関数のみで書かれており、I/O はありません。永続化は `Repository` インターフェースを通します。
- 時刻と ID の生成は外部から注入します（`Clock` / `IdGenerator`）。
- 失敗は例外ではなく `Result` 型で返します。
- ESM のみで配布し、型定義を同梱しています。Node.js 22 以上が必要です。

## エントリポイント

npm パッケージ `entities-models` は、3 つのエントリポイントを公開しています。

| import 元                | 内容                                                                                                                             |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------- |
| `entities-models`        | エンティティの型、zod v4 のランタイムスキーマ、ファクトリ（`createItem` など）、`Result` とヘルパー、`Clock` / `IdGenerator`     |
| `entities-models/core`   | その上に載るドメインロジック（在庫操作、検索・集計、カテゴリ / 場所のツリー、リポジトリ、`persist`）                             |
| `entities-models/effect` | [Effect](https://effect.website) v4 との相互変換（`toEffect`、`persistEffect` など）。任意の peer dependency `effect` が必要です |

`entities-models/core` は `entities-models` の内容を再エクスポートしません。型やファクトリは `entities-models` から import してください。

## インストール

```sh
pnpm add entities-models
# npm install entities-models
```

## 使い方

### entities-models: 作成・パース・Result

```ts
import { createItem, defaultContext, parseItem } from "entities-models";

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

### entities-models/core: 在庫操作と永続化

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
} from "entities-models/core";
import {
  createItem,
  fixedClock,
  type OpContext,
  sequentialIdGenerator,
} from "entities-models";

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

### entities-models/core: 検索・並べ替え・集計

```ts
import {
  expiringWithin,
  filterItems,
  groupByStatus,
  lowStock,
  searchItems,
  sortItems,
} from "entities-models/core";
import type { Item } from "entities-models";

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

### entities-models/core: カテゴリ / 場所のツリー

```ts
import {
  buildTree,
  filterItems,
  getDescendantIds,
  getPath,
} from "entities-models/core";
import { createCategory, defaultContext, type Item } from "entities-models";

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

### entities-models/core: リポジトリ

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
import { createInMemoryStore, getOrError } from "entities-models/core";
import { asItemId } from "entities-models";

const store = createInMemoryStore();
const found = await getOrError(store.items, asItemId("missing"), "Item");
if (!found.ok) {
  console.log(found.error.code); // "NOT_FOUND"
}
```

### entities-models: Result ヘルパー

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
} from "entities-models";
import { consume } from "entities-models/core";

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

### entities-models/core: API への送信（persist）

ファクトリと在庫操作は純粋な同期関数のままにして、I/O は `persist` に渡す `send` 関数で行います。`persist` は axios や fetch に依存しません。

- `result` が失敗ならそのまま返し、`send` は呼びません。
- `send` が throw / reject すると `SEND_FAILED` になります。元のエラーは `error.details.cause` に入ります。
- `parse`（`parseItem` など）を渡すとレスポンスを検証し、不正なら `VALIDATION_FAILED` を返します。
- `send` の失敗で Promise が reject されることはありません（`parse` が例外を投げた場合はそのまま reject されます。`parseItem` などは例外を投げません）。

```ts
import axios from "axios";
import { createItem, defaultContext, parseItem } from "entities-models";
import { persist } from "entities-models/core";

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

### entities-models/effect: Effect との連携

`effect`（v4）は任意の peer dependency です。使う場合だけ `pnpm add effect` してください。`entities-models` と `entities-models/core` は `effect` を import しないので、使わないアプリのバンドルには影響しません。

```ts
import axios from "axios";
import { Effect } from "effect";
import { createItem, defaultContext, parseItem } from "entities-models";
import {
  fromEffectResult,
  persistEffect,
  toEffect,
  toEffectResult,
} from "entities-models/effect";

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
- **小数の数量は丸めません。** `0.1 + 0.2` のような浮動小数点誤差はそのまま残ります。
- **ツリー関数に素の文字列リテラルの ID を渡すと型推論に失敗します。** `getDescendantIds(nodes, "c1")` のような呼び出しは通りません。`CategoryId` / `LocationId` などのブランド型 ID（`asCategoryId("c1")` など）を渡してください。
- **`filterItems` の `categoryIds` は完全一致です。** サブカテゴリを含めるなら `getDescendantIds` で展開してから渡します（上の例を参照）。
- **実行時に凍結されるのは一部のオブジェクトだけです。** 型はすべて readonly です。スキーマ / `createXxx` / `parseXxx` / `updateItem` の出力は zod の `.readonly()` により `Object.freeze` されており、変更すると strict mode では例外になります。一方、在庫操作（`restock` など）が返す `item` / `movement` や、リポジトリが返すコピーは凍結されていないことがあります。実行時の凍結を前提にせず、型の readonly に従ってください。

## 開発

```sh
pnpm install
pnpm build
pnpm typecheck
pnpm test
pnpm lint         # biome check
pnpm check:package # publint + attw（先に pnpm build が必要）
```

ソースは `src/models`（`entities-models`）と `src/core`（`entities-models/core`）に分かれています。`src/core` は `src/models` を相対パスで import します。

### GitHub Actions の固定

ワークフローが使う action は、[`gh actions-lock`](https://github.com/github/gh-actions-lock) でコミット SHA に固定し、`.github/workflows/actions.lock` に記録しています。PR と `main` への push では Actions Lock ワークフローが lockfile を検証します。

ワークフローを追加したり `uses:` を変更したりしたら、lockfile を更新してコミットしてください。

```sh
gh extension install github/gh-actions-lock   # 初回のみ
gh actions-lock
```

## リリース

バージョン管理と npm への公開は [Changesets](https://changesets.dev) と GitHub Actions（`.github/workflows/publish.yml`）で行います。

1. 変更を含む PR で `pnpm changeset` を実行し、生成された `.changeset/*.md` をコミットする。
2. PR が `main` にマージされると、Publish ワークフローが「chore: version packages」PR を作成・更新する（バージョン番号と CHANGELOG の更新）。
3. その PR をマージすると、ビルド・型チェック・テスト・パッケージ検査の後に npm へ公開し、GitHub Release を作成する。

公開は npm の [Trusted Publishing](https://docs.npmjs.com/trusted-publishers)（OIDC）で行うため、npm トークンは使いません。

### 初回セットアップ

Trusted Publishing は公開済みのパッケージに対して npmjs.com で設定するため、初回だけ手動で公開します。

1. npm にログインする（`npm login`）。
2. ローカルで初回公開する。

   ```sh
   pnpm install
   pnpm build
   pnpm publish
   ```

3. npmjs.com の `entities-models` の Settings → Trusted publishing で GitHub Actions を追加する。
   - Organization or user: `UtakataKyosui`
   - Repository: `entities-models`
   - Workflow filename: `publish.yml`
   - Environment name: `npm`
   - Allowed actions: `npm publish` を許可する
4. GitHub リポジトリの Settings → Environments で Environment `npm` を作成する（publish ジョブが使う）。必要なら Deployment branches を `main` に制限する。
5. GitHub リポジトリの Settings → Actions → General で「Allow GitHub Actions to create and approve pull requests」を有効にする。
6. リポジトリ変数 `NPM_PUBLISH` を `true` に設定する（`gh variable set NPM_PUBLISH --body true`）。未設定の間、ワークフローは version PR の作成だけを行い、公開はしない。

`publishConfig.registry` で公開先を `https://registry.npmjs.org/` に固定しています。pnpm の registry 設定をミラーに向けていても、公開先は変わりません。

## ライセンス

[MIT](./LICENSE)
