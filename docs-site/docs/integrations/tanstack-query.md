---

title: TanStack Query で保存結果を反映する
description: API 応答を検証し、詳細キャッシュを更新して一覧を再取得する。
---

[アプリへの組み込み](/integrations)

例では `@tanstack/react-query` と `@utakatakyosui/btsu` を使います。登録 API の実装例は [Next.js](/integrations/nextjs) を参照してください。

アプリの `QueryClientProvider` の内側で使う例です。アプリ側で `GET /api/items` も用意し、認可された範囲の `Item[]` を返します。`queryFn` と `mutationFn` は、HTTP エラーや不正なレスポンスを例外に変換し、成功したモデルをキャッシュに渡します。Next.js ではこれらの hooks を Client Component から呼びます。

```ts
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { parseItem } from "@utakatakyosui/btsu/models";

function readItem(json: unknown) {
  const result = parseItem(json);
  if (!result.ok) throw new Error(result.error.message);
  return result.value;
}

export function useItems() {
  return useQuery({
    queryKey: ["items", "list"],
    queryFn: async ({ signal }) => {
      const response = await fetch("/api/items", { signal });
      if (!response.ok) throw new Error(`一覧の取得に失敗しました (${response.status})`);
      const json: unknown = await response.json();
      if (!Array.isArray(json)) throw new Error("一覧の形式が不正です");
      return json.map(readItem);
    },
  });
}

export function useCreateItem() {
  const queryClient = useQueryClient();
  return useMutation({
    retry: false,
    mutationFn: async (input: { name: string }) => {
      const response = await fetch("/api/items", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      if (!response.ok) throw new Error(`登録に失敗しました (${response.status})`);
      return readItem(await response.json());
    },
    onSuccess: (saved) => {
      queryClient.setQueryData(["items", "detail", saved.id], saved);
      void queryClient.invalidateQueries({ queryKey: ["items", "list"] });
    },
  });
}
```

サーバーに渡す検索条件やページ番号は一覧の query key に含めます。同じ `QueryClient` で複数のアカウントを扱う場合は、キーに取得範囲も含めます。一覧の再取得が失敗しても、既存のデータがあれば表示を保ち、再取得できるようにします。通信が途切れて登録結果が不明な場合は、再送する前に最新の状態を確認します。[Query Functions](https://tanstack.com/query/latest/docs/framework/react/guides/query-functions) · [Invalidations from Mutations](https://tanstack.com/query/latest/docs/framework/react/guides/invalidations-from-mutations) · [保存とキャッシュの貸出デモ](/saving)

取得済み一覧の表示と絞り込みは [React](/integrations/react) のガイドを参照してください。
