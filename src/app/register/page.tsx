import { Suspense } from "react";
import { readShare } from "@/lib/share-target";
import { addSavedPage, previewSavedPage } from "../actions";
import { SavedPageForm } from "../saved-page-form";

// 登録画面: 行きたい場所のページを保存する。保存してもやめても地図に戻る。
// Android の「共有」から開いたときは、共有された URL を入れておく
export default function RegisterPage({ searchParams }: PageProps<"/register">) {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 px-6 py-12">
      <h1 className="text-2xl font-semibold">行きたい場所を保存</h1>
      <Suspense>
        <RegisterForm searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function RegisterForm({ searchParams }: Pick<PageProps<"/register">, "searchParams">) {
  const share = readShare(await searchParams);
  const url = share && share !== "not_found" ? share.url : "";
  return (
    <>
      {share === "not_found" && (
        <p className="text-sm text-red-700 dark:text-red-400">共有された中身に URL がありませんでした。ページの URL を入れてください。</p>
      )}
      <SavedPageForm
        key={url}
        action={addSavedPage}
        submitLabel="保存"
        defaults={{ title: "", url, related_places: [], comment: "", tags: [] }}
        titleOptional
        preview={previewSavedPage}
        cancelHref="/"
      />
    </>
  );
}
