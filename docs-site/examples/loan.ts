import {
  commitChange,
  createInMemoryStore,
  filterItems,
  lendItem,
} from "@utakatakyosui/btsu/core";
import {
  createItem,
  defaultContext,
  type Item,
} from "@utakatakyosui/btsu/models";

function element<T extends HTMLElement>(selector: string): T {
  const found = document.querySelector<T>(selector);
  if (!found) throw new Error(`Missing element: ${selector}`);
  return found;
}

const created = createItem({ name: "カメラ" }, defaultContext);
if (!created.ok) throw new Error(created.error.message);
const id = created.value.id;
const store = createInMemoryStore({ items: [created.value] });
let detail = created.value;
let lists = [created.value];

const lend = element<HTMLButtonElement>("#lend");
const refresh = element<HTMLButtonElement>("#refresh");
const saveMode = element<HTMLSelectElement>("#save-mode");
const failRead = element<HTMLInputElement>("#fail-read");
const message = element("#message");
let needsConfirmation = false;

function render() {
  element("#detail").textContent =
    `${detail.name}（${detail.status === "lent" ? "貸出中" : "貸出可能"}）`;
  const names = (items: Item[]) =>
    items.map((item) => item.name).join("、") || "なし";
  element("#available").textContent = names(
    filterItems(lists, { status: "active" }),
  );
  element("#borrowed").textContent = names(
    filterItems(lists, { status: "lent" }),
  );
}

const delay = () => new Promise<void>((resolve) => setTimeout(resolve, 350));

// この関数はサーバー側の処理をメモリ上で再現する。
async function saveLoan(mode: string) {
  await delay();
  const current = await store.items.get(id);
  if (!current) throw new Error("備品が見つかりません");
  const change = lendItem(current, { borrower: "佐藤" }, defaultContext);
  if (!change.ok)
    return { saved: false, message: change.error.message } as const;
  if (mode === "reject")
    return { saved: false, message: "サーバーが保存を拒否しました" } as const;

  await commitChange(store, change.value);
  if (mode === "lost") throw new Error("保存後に応答が途切れました");
  return { saved: true, item: change.value.item } as const;
}

async function refreshLists() {
  await delay();
  if (failRead.checked) {
    message.textContent = needsConfirmation
      ? "保存結果が不明です。既存の表示を保持しています。「一覧を再取得」で確認してください。"
      : "一覧を再取得できませんでした。既存の一覧を保持しています。再試行できます。";
    return;
  }
  const snapshot = await store.items.list();
  const current = snapshot.find((item) => item.id === id);
  if (current) detail = current;
  lists = snapshot;
  needsConfirmation = false;
  render();
  message.textContent = "最新の詳細と一覧を表示しています。";
}

async function run(operation: () => Promise<void>) {
  lend.disabled = true;
  refresh.disabled = true;
  try {
    await operation();
  } finally {
    lend.disabled = needsConfirmation || detail.status !== "active";
    refresh.disabled = false;
  }
}

lend.addEventListener(
  "click",
  () =>
    void run(async () => {
      message.textContent = "保存中…";
      try {
        const result = await saveLoan(saveMode.value);
        if (!result.saved) {
          message.textContent = result.message;
          return;
        }
        detail = result.item;
        render();
        message.textContent = "保存済み。一覧を再取得しています…";
      } catch {
        needsConfirmation = true;
        message.textContent = "保存結果が不明です。最新状態を確認しています…";
      }
      await refreshLists();
    }),
);

refresh.addEventListener(
  "click",
  () =>
    void run(async () => {
      message.textContent = "表示を保ったまま再取得しています…";
      await refreshLists();
    }),
);

render();
