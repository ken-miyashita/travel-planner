import Link from "next/link";
import { Suspense } from "react";
import { addSavedPage, signOut } from "./actions";
import { SavedPageForm } from "./saved-page-form";
import { listSavedPages } from "@/lib/saved-pages";

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-8 px-6 py-12">
      <header className="flex items-center justify-between">
        <h1 className="text-3xl font-semibold">旅行プランナー</h1>
        <form action={signOut}>
          <button type="submit" className="text-sm text-zinc-600 underline dark:text-zinc-400">
            ログアウト
          </button>
        </form>
      </header>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">行きたい場所を保存</h2>
        <SavedPageForm action={addSavedPage} submitLabel="保存" resetOnSuccess />
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">保存した場所</h2>
        <Suspense fallback={<p className="text-zinc-500">読み込み中…</p>}>
          <SavedPageList />
        </Suspense>
      </section>
    </main>
  );
}

async function SavedPageList() {
  const pages = await listSavedPages();
  if (pages.length === 0) {
    return <p className="text-zinc-500">まだ保存した場所はありません。</p>;
  }

  return (
    <ul className="flex flex-col gap-3">
      {pages.map((page) => (
        <li key={page.id} className="flex flex-col gap-1 rounded-md border border-zinc-200 p-4 dark:border-zinc-800">
          <div className="flex items-baseline justify-between gap-4">
            <span className="text-lg font-medium">{page.title}</span>
            <Link href={`/pages/${page.id}/edit`} className="text-sm underline">
              編集
            </Link>
          </div>
          <a href={page.url} target="_blank" rel="noopener noreferrer" className="break-all text-sm text-blue-700 underline dark:text-blue-400">
            {page.url}
          </a>
          {page.tags.length > 0 && (
            <ul className="flex flex-wrap gap-2">
              {page.tags.map((tag) => (
                <li key={tag} className="rounded-full bg-zinc-100 px-2 py-0.5 text-xs dark:bg-zinc-800">
                  {tag}
                </li>
              ))}
            </ul>
          )}
        </li>
      ))}
    </ul>
  );
}
