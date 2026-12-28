import Link from "next/link";
import { Suspense } from "react";
import { placePath } from "@/lib/place-path";
import { listSavedPages, type SavedPage } from "@/lib/saved-pages";
import { TagPagesButton } from "./tag-pages-button";

// 一覧画面: 保存したすべてのページを並べる。位置が見つからず地図に出ないものも含む。
export default function ListPage() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 px-6 py-12">
      <Link href="/" className="text-sm underline">
        ← 地図に戻る
      </Link>
      <Suspense fallback={<p className="text-zinc-500">読み込み中…</p>}>
        <SavedPagesSection />
      </Suspense>
    </main>
  );
}

async function SavedPagesSection() {
  const pages = await listSavedPages();
  const untagged = pages.filter((p) => p.tagged_at == null).length;
  return (
    <section className="flex flex-col gap-3">
      <h1 className="text-2xl font-semibold">
        保存した場所
        {pages.length > 0 && (
          <span className="ml-1 text-base font-normal text-zinc-500">（{pages.length} 件）</span>
        )}
      </h1>
      {untagged > 0 && <TagPagesButton count={untagged} />}
      {pages.length === 0 ? (
        <p className="text-zinc-500">まだ保存した場所はありません。</p>
      ) : (
        <SavedPageList pages={pages} />
      )}
    </section>
  );
}

function SavedPageList({ pages }: { pages: SavedPage[] }) {
  return (
    <ul className="flex flex-col gap-3">
      {pages.map((page) => (
        <li key={page.id} className="flex flex-col gap-1 rounded-md border border-zinc-200 p-4 dark:border-zinc-800">
          <div className="flex items-baseline justify-between gap-4">
            <Link href={placePath(page.title)} className="text-lg font-medium underline-offset-4 hover:underline">
              {page.title}
            </Link>
            <Link href={`/pages/${page.id}/edit`} className="text-sm underline">
              編集
            </Link>
          </div>
          <a href={page.url} target="_blank" rel="noopener noreferrer" className="break-all text-sm text-blue-700 underline dark:text-blue-400">
            {page.page_title ?? page.url}
          </a>
          {(page.lat == null || page.lng == null) && (
            <p className="text-xs text-amber-700 dark:text-amber-400">
              位置が見つからず、地図には出ていません（地名を直して更新すると探し直します）
            </p>
          )}
          {page.tags.length > 0 && (
            <ul aria-label="タグ" className="flex flex-wrap gap-2">
              {page.tags.map((tag) => (
                <li
                  key={tag}
                  className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs text-emerald-900 dark:bg-emerald-900 dark:text-emerald-100"
                >
                  {tag}
                </li>
              ))}
            </ul>
          )}
          {page.related_places.length > 0 && (
            <ul aria-label="関連地名" className="flex flex-wrap gap-2">
              {page.related_places.map((name) => (
                <li key={name} className="rounded-full bg-zinc-100 px-2 py-0.5 text-xs dark:bg-zinc-800">
                  {name}
                </li>
              ))}
            </ul>
          )}
        </li>
      ))}
    </ul>
  );
}
