# @utakatakyosui/shishutsu

買いたい物や払う予定の出費（支出予定）と、それを賄う資産を扱うモデルと基本ロジックです。見積額・優先度・購入可能日・期限を持つ予定を登録し、購入・取り消しの状態管理、絞り込み、並べ替え、通貨ごとの合計を計算します。登録した資産（残高と毎月の積立額）から、各予定をいつごろ買えるかの目安も出せます。金額は小数を正確に扱う 10 進数の文字列です。I/O や保存はアプリ側で行います。

- `@utakatakyosui/shishutsu` / `models`: 支出予定と資産の型、Zod スキーマ、作成・検証・編集、10 進数金額のスキーマと比較
- `@utakatakyosui/shishutsu/core`: 購入・取り消し・再開、絞り込み、並べ替え、通貨ごとの合計と累計、資金・資産からの購入時期の目安、共通リポジトリ

ESM のみ、型定義同梱。Node.js 22 以上に対応します。共通の検証・時刻・ID 生成・永続化ヘルパーには `@utakatakyosui/utils-core` を利用します。`@utakatakyosui/btsu` のインストールは不要です。

```sh
pnpm add @utakatakyosui/shishutsu
```

## 作成と購入

```ts
import { createExpensePlan, defaultContext } from "@utakatakyosui/shishutsu";
import {
  markExpensePurchased,
  sumDecimalMoney,
  totalPlannedByCurrency,
} from "@utakatakyosui/shishutsu/core";

const created = createExpensePlan(
  {
    title: "冷蔵庫",
    category: "家電",
    estimate: { amount: "128000.50", currency: "JPY" },
    priority: "high",
    deadline: "2027-03-31",
  },
  defaultContext,
);
if (!created.ok) throw new Error(created.error.message);
console.log(created.value.estimate.amount); // "128000.5"（正規化済み）

const totals = totalPlannedByCurrency([created.value]);
// { ok: true, value: [{ amount: "128000.5", currency: "JPY" }] }

// 金額を省略すると見積額で購入したものとして記録する。
const purchased = markExpensePurchased(
  created.value,
  { date: "2027-02-11", amount: { amount: "119800", currency: "JPY" } },
  defaultContext,
);
if (!purchased.ok) throw new Error(purchased.error.message);
console.log(purchased.value.status); // "purchased"
// 更新後の予定をアプリ側で保存する。

const sum = sumDecimalMoney([
  { amount: "0.1", currency: "USD" },
  { amount: "0.2", currency: "USD" },
]);
// { ok: true, value: [{ amount: "0.3", currency: "USD" }] }
```

`createExpensePlan` は `OpContext` の時刻・ID を使い、入力を検証してから ID と時刻を取得します。テストでは `fixedClock` / `sequentialIdGenerator` を利用できます。失敗は共通の `Result<T, DomainError>` で返します。`parseExpensePlan` は JSON や永続化データの検証に使えます。`ExpensePlanId` はブランド付き文字列です。モデルは readonly で、スキーマ出力は凍結されます。

## フィールドの制約

| フィールド               | 必須 | 制約                                                                                                                                           |
| ------------------------ | ---- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`                     | 必須 | 空でない文字列。`createExpensePlan` が付与                                                                                                     |
| `title`                  | 必須 | 前後の空白を除いて 1〜200 文字                                                                                                                 |
| `category`               | 任意 | `title` と同じラベル。`家電` のような自由なラベル                                                                                              |
| `notes`                  | 任意 | 2000 文字以下。空文字も可、空白は保持                                                                                                          |
| `estimate`               | 必須 | 見積額。`{ amount, currency }` の 10 進数金額（[金額の形式](#金額の形式)）                                                                     |
| `priority`               | 必須 | `high` / `medium` / `low`。作成時に省略すると `medium`                                                                                         |
| `earliestDate`           | 任意 | `YYYY-MM-DD`。これより前には買わない日（購入可能になる日）                                                                                     |
| `deadline`               | 任意 | `YYYY-MM-DD`。この日までに買いたい日。`earliestDate` と両方あるときは `earliestDate` 以降                                                      |
| `status`                 | 必須 | `planned` / `purchased` / `cancelled`。作成時は `planned`                                                                                      |
| `purchase`               | 条件 | `{ date, amount }`。`date` は `YYYY-MM-DD` で作成日以降、`amount` は見積額と同じ通貨の 10 進数金額。`status` が `purchased` のときだけ存在する |
| `createdAt`、`updatedAt` | 必須 | UTC の ISO 8601 日時（ミリ秒 3 桁、`Z` 終端）                                                                                                  |

任意項目が未設定のときはキーを省略します。`category: undefined` のように値が `undefined` のキーは検証エラーになります。

`updateExpensePlan` は `planned` の予定だけを編集でき、`title`・`priority`・`estimate`・`category`・`notes`・`earliestDate`・`deadline` を変更します。省略したキーや `undefined` は値を維持し、`null` は `category`・`notes`・`earliestDate`・`deadline` を削除します。`planned` 以外の予定を編集すると `INVALID_TRANSITION`（`details: { from, to: "planned" }`）を返します。

## 状態の遷移

| 操作                   | 変更前                    | 変更後      | 補足                                         |
| ---------------------- | ------------------------- | ----------- | -------------------------------------------- |
| `markExpensePurchased` | `planned`                 | `purchased` | `purchase` を記録。金額の省略時は `estimate` |
| `cancelExpensePlan`    | `planned`                 | `cancelled` | 予定を取り消す                               |
| `reopenExpensePlan`    | `purchased` / `cancelled` | `planned`   | `purchase` を削除する                        |

上記以外の遷移は `INVALID_TRANSITION`（`details: { from, to }`）を返します。購入日には予定の作成日以降の日付を、購入額には見積額と同じ通貨を指定します。満たさない場合は時刻を取得する前に `VALIDATION_FAILED` を返します。購入済みの予定を取り消すには、いったん `reopenExpensePlan` で `planned` に戻します。どの操作も入力の予定を検証してから `updatedAt` を更新し、入力は変更しません。購入記録が不正な場合は `VALIDATION_FAILED` です。

## 絞り込みと並び順

`filterExpensePlans` は `status`・`priority`・`category`・`currency`（`estimate` の通貨）の完全一致と、`query` によるタイトル・種類・メモの部分一致（NFKC・小文字化）で絞り込みます。入力の順序を保ちます。

`sortExpensePlans` は新しい配列を次の順で返します。

1. `priority`: `high` → `medium` → `low`
2. `deadline` の早い順。期限なしは後ろ
3. `earliestDate` の早い順。購入可能日なしは前
4. `createdAt` の早い順
5. `id` の昇順

## 通貨ごとの合計

- `sumDecimalMoney`: 金額の配列を通貨ごとに正確に合計し、通貨コード順に返します。空配列は `[]` です。
- `totalPlannedByCurrency`: `planned` の予定の `estimate` を通貨ごとに合計します。
- `cumulativePlannedTotals`: `planned` の予定を `sortExpensePlans` の順に並べ、予定ごとに同じ通貨の累計（`{ plan, cumulative }`）を返します。

不正な金額が含まれると `VALIDATION_FAILED` を返します。異なる通貨どうしは合算しません。合計や累計は、入力の上限である整数 15 桁を超えることがあり、その場合は `DecimalAmountSchema` で再検証できません。

## 購入時期の目安を出す

`suggestPurchaseMonths(plans, funds, startMonth)` は、登録した資金（通貨ごとの残高と毎月の積立額）から、`planned` の予定をいつごろ買えるかを月単位で見積もります。現在の月（`YYYY-MM`）はアプリ側で渡します。

```ts
import { suggestPurchaseMonths } from "@utakatakyosui/shishutsu/core";

// plans: 保存済みの支出予定。例として見積 100000 円・期限 2027-03-31 の冷蔵庫だけを含む。
const suggestions = suggestPurchaseMonths(
  plans,
  [{ currency: "JPY", balance: "90000", monthlySavings: "3000" }],
  "2026-11",
);
if (!suggestions.ok) throw new Error(suggestions.error.message);
for (const item of suggestions.value) {
  console.log(
    item.plan.title,
    item.suggestedMonth,
    item.reason,
    item.meetsDeadline,
  );
}
// 冷蔵庫 2027-03 affordable true（不足額 10000 ÷ 3000 → 切り上げて 4 か月後）
```

- 予定は `cumulativePlannedTotals` と同じく `sortExpensePlans` の順（優先度、期限）に並べ、同じ通貨の累計額を残高と積立で順に賄うものとして計算します。
- 不足額（累計 − 残高）が 0 以下なら `startMonth` です。不足する場合は、積立が `startMonth` の翌月から毎月入るものとして、不足額 ÷ 積立額を切り上げた月数 `k` を足した月（`startMonth` + `k` か月）を返します。計算は 10 進数で正確に行います。
- `earliestDate` の月のほうが遅い場合は、その月にします。
- `reason` は、月が決まれば `affordable`、積立額が 0 で賄えない場合や 9999-12 を超える場合は `insufficient_savings`（`suggestedMonth: null`）、その通貨の資金がなければ `no_funds`（`suggestedMonth: null`）です。
- `shortfall` は開始月の不足額（同じ通貨で優先順に並べた累計額から現在の残高を引いた額）です。残高で足りる場合は `"0"`、その通貨の資金が未登録なら `null` です。
- `meetsDeadline` は、提案月が `deadline` の月以前なら `true`、後なら `false` です。期限がない場合や提案月がない場合は `null` です。
- 資金は `AvailableFundsSchema`（`{ currency, balance, monthlySavings }`、金額は 10 進数の文字列）、月は `YearMonthSchema`（`YYYY-MM`）で検証します。不正な値や、同じ通貨の資金が複数ある場合は `VALIDATION_FAILED` を返します。通貨の換算は行いません。

利息、収入の変動、予定外の出費は考慮しない簡単な目安です。登録した資産から資金を集計する場合は次の節を参照してください。

## 資産を登録して購入時期の目安を出す

`Asset` は利用者が登録する資産（財布の現金、銀行口座、投資口座など）です。`createAsset` で作成し、`suggestPurchaseMonthsFromAssets(plans, assets, startMonth)` で資産から直接購入時期の目安を出せます。

```ts
import { createAsset, defaultContext } from "@utakatakyosui/shishutsu";
import {
  availableFundsFromAssets,
  suggestPurchaseMonthsFromAssets,
} from "@utakatakyosui/shishutsu/core";

const inputs = [
  { name: "財布", kind: "cash", balance: { amount: "20000", currency: "JPY" } },
  {
    name: "普通預金",
    kind: "bank",
    balance: { amount: "70000", currency: "JPY" },
    monthlyContribution: { amount: "3000", currency: "JPY" },
  },
  {
    name: "生活防衛資金",
    kind: "bank",
    balance: { amount: "1000000", currency: "JPY" },
    usableForPurchases: false, // 購入の計画には使わない
  },
] as const;
const assets = inputs.map((input) => {
  const created = createAsset(input, defaultContext);
  if (!created.ok) throw new Error(created.error.message);
  return created.value;
});

const funds = availableFundsFromAssets(assets);
// { ok: true, value: [{ currency: "JPY", balance: "90000", monthlySavings: "3000" }] }

// plans: 前節と同じく見積 100000 円・期限 2027-03-31 の冷蔵庫だけを含む。
const suggestions = suggestPurchaseMonthsFromAssets(plans, assets, "2026-11");
// value[0]: { suggestedMonth: "2027-03", reason: "affordable", meetsDeadline: true, ... }
```

| フィールド               | 必須 | 制約                                                                            |
| ------------------------ | ---- | ------------------------------------------------------------------------------- |
| `id`                     | 必須 | 空でない文字列（`AssetId`）。`createAsset` が付与                               |
| `name`                   | 必須 | 前後の空白を除いて 1〜200 文字                                                  |
| `kind`                   | 必須 | `cash` / `bank` / `investment` / `other`                                        |
| `balance`                | 必須 | 現在の残高。10 進数金額（[金額の形式](#金額の形式)）                            |
| `monthlyContribution`    | 任意 | 毎月の積立・入金額。10 進数金額で、通貨は `balance` と同じ                      |
| `usableForPurchases`     | 必須 | `false` なら購入の計画に使わない（生活防衛資金など）。作成時に省略すると `true` |
| `notes`                  | 任意 | 2000 文字以下。空文字も可、空白は保持                                           |
| `createdAt`、`updatedAt` | 必須 | UTC の ISO 8601 日時（ミリ秒 3 桁、`Z` 終端）                                   |

- `parseAsset` は JSON や永続化データの検証に使えます。任意項目が未設定のときはキーを省略し、未知のキーは検証エラーです。
- `updateAsset` は `name`・`kind`・`balance`・`monthlyContribution`・`usableForPurchases`・`notes` を変更します。省略したキーや `undefined` は値を維持し、`null` は `monthlyContribution`・`notes` を削除します。`balance` の通貨を変える場合は `monthlyContribution` も同じ通貨にするか削除します。検証してから時刻を取得します。
- `availableFundsFromAssets` は各資産を検証し、`usableForPurchases: false` の資産を除いて通貨ごとに集計します。`balance` は残高の合計、`monthlySavings` は `monthlyContribution` の合計（なければ `"0"`）で、通貨コード順に返します。不正な資産や重複する資産 ID は `VALIDATION_FAILED`（`path` の先頭が配列の位置）になります。
- 集計額は `AvailableFundsSchema` の上限（整数 15 桁）を超えることがあります。その場合 `suggestPurchaseMonths` に渡すと `VALIDATION_FAILED` になりますが、`suggestPurchaseMonthsFromAssets` は集計額をそのまま使います。資産から計算するときは `suggestPurchaseMonthsFromAssets` を使ってください。
- OpenAPI では `kind` を `enum: [cash, bank, investment, other]`、`usableForPurchases` を `boolean`、金額を `estimate` と同じ文字列の形で表します。Drizzle では金額列を `numeric(21, 6)`（SQLite は `text`）と通貨列に分けて保存し、読み込み時に `{ amount, currency }` にまとめてから `parseAsset` に渡します。

## 金額の形式

金額（`DecimalAmount`）は 0 以上の 10 進数の文字列です。`DecimalMoney` は `{ amount, currency }` で、`currency` は `JPY` や `USD` のような英大文字 3 文字です（ISO 4217 の一覧との照合は行いません）。

- 整数部は 15 桁以下、小数部は 6 桁以下です。
- 符号、指数表記（`1e5`）、先頭のゼロ（`01`）、`Infinity`、16 進数は受け付けません。数値型（`1500`）ではなく文字列（`"1500"`）で渡します。
- 検証後は正規化され、小数部末尾のゼロを除きます（`"1500.50"` → `"1500.5"`、`"1.0"` → `"1"`）。正規化した値は再検証しても同じ値になります。
- `compareDecimalAmounts(a, b)` は数値として比較し `-1` / `0` / `1` を返します。入力は検証済みの金額を前提とし、改めて検証しません。

### utils-core の `Money` を使わない理由

`@utakatakyosui/utils-core` の `Money` は、金額を最小通貨単位の整数（USD 12.34 → `1234`）で持ちます。支出予定の見積額や資産の残高は利用者が入力する値で、通貨によって小数の桁数が異なり、資産に基づく購入時期の計算では積立額の割り算などの正確な 10 進数計算が必要になります。そのため shishutsu は金額を 10 進数の文字列で持ちます。

- 文字列のまま JSON に変換でき、浮動小数点の丸め誤差が入りません。
- 計算には内部で [decimal.js](https://mikemcl.github.io/decimal.js/) を使います。`Decimal` は公開 API の型に現れず、グローバル設定も変更しません。

## エンティティ定義と既存スキーマの連携

`ExpensePlan` のフィールドと制約は `ExpensePlanSchema` で定義しています。アプリの API や DB とフィールド名・型が異なる場合は、境界で変換してから `parseExpensePlan` に渡してください。[モデル定義と TSDoc](https://github.com/UtakataKyosui/entities-models/blob/main/packages/shishutsu/src/models.ts)

### OpenAPI (`openapi.yaml` など)

`ExpensePlan` をそのまま JSON で返す場合は、`components.schemas` のレスポンス定義を以下に合わせます。レスポンスで任意項目が未設定ならキーを省略します。[OpenAPI 3.1 の Schema Object](https://spec.openapis.org/oas/v3.1.0#schema-object)

| フィールド                 | 必須 | OpenAPI の型と制約                                                                                                                    |
| -------------------------- | ---- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `id`                       | 必須 | `string`、`minLength: 1`                                                                                                              |
| `title`                    | 必須 | `string`、前後の空白を除いた状態で `minLength: 1`、`maxLength: 200`                                                                   |
| `category`                 | 任意 | `string`、ラベルの長さは `title` と同じ                                                                                               |
| `notes`                    | 任意 | `string`、`maxLength: 2000`                                                                                                           |
| `estimate`                 | 必須 | `object`。`amount` は `string`、`pattern: '^(0\|[1-9][0-9]{0,14})([.][0-9]{1,6})?$'`。`currency` は `string`、`pattern: '^[A-Z]{3}$'` |
| `priority`                 | 必須 | `string`、`enum: [high, medium, low]`                                                                                                 |
| `status`                   | 必須 | `string`、`enum: [planned, purchased, cancelled]`                                                                                     |
| `earliestDate`、`deadline` | 任意 | `string`、`format: date`                                                                                                              |
| `purchase`                 | 条件 | `object`、`date`（`format: date`）と `amount`（`estimate` と同じ形）の 2 項目とも必須。`status` が `purchased` のときだけ含める       |
| `createdAt`、`updatedAt`   | 必須 | `string`、`format: date-time`、`pattern: '[.][0-9]{3}Z$'`。UTC の `Z` 終端とミリ秒 3 桁                                               |

金額を `type: number` にすると、クライアントの JSON パーサーが浮動小数点に変換して誤差が生じるため、文字列のまま受け渡します。作成リクエストは `CreateExpensePlanInput` に合わせ、`title` と `estimate` を必須にします。`createExpensePlan` が ID・状態・日時を付与します。更新リクエストは `ExpensePlanPatch` に合わせ、値を消せる 4 項目（`category`、`notes`、`earliestDate`、`deadline`）を `type: [string, 'null']` で表せます。

### Drizzle ORM

アプリのテーブルとマイグレーションを使い、読み込み時に列名をモデルのキーに合わせます。たとえば `created_at` を `createdAt`、`estimate_amount` と `estimate_currency` を `estimate` にまとめ、日時列が `Date` を返す設定なら `toISOString()` で変換します。未設定を表す任意列の SQL `NULL` はキーを省略してから `parseExpensePlan` に渡します。[Drizzle のテーブル定義](https://orm.drizzle.team/docs/sql-schema-declaration)

金額列は PostgreSQL なら `numeric(21, 6)`、SQLite なら正確な 10 進数型がないため `text` で保存します。Drizzle の `numeric` は既定で文字列を返します。`mode: "number"` は浮動小数点に変換されるため使わないでください。`numeric(21, 6)` から読んだ `"128000.500000"` のような値も `parseExpensePlan` が `"128000.5"` に正規化するので、値の比較は検証後に行います。

保存時は任意列を消す場合に nullable な列へ明示的に SQL `NULL` を書き込みます。`@utakatakyosui/shishutsu/core` の `Repository<ExpensePlan, ExpensePlanId>` を使う場合は、`save` を ID による upsert として実装し、列とモデルの変換をリポジトリに置けます。

## Valibot で使う

`@utakatakyosui/shishutsu/valibot` に、このパッケージの公開スキーマの Valibot 版（`ExpensePlanSchema`・`AssetSchema`・`DecimalMoneySchema`・`AvailableFundsSchema` など）があります。Zod 版と同じ入力を受け付け、同じ出力型（ブランド型を含む）を返し、出力を凍結します。`parseWith` に渡すと `Result` で検証できます。

```ts
import { parseWith } from "@utakatakyosui/utils-core";
import { ExpensePlanSchema } from "@utakatakyosui/shishutsu/valibot";

const plan = parseWith(ExpensePlanSchema, JSON.parse(stored));
```

`valibot`（`^1.5.0`）は任意の peer dependency です。使う場合だけインストールしてください。Zod 版のスキーマと関数は従来どおり使えます。

## ライセンス

[MIT](https://github.com/UtakataKyosui/entities-models/blob/main/LICENSE)
