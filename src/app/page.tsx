import Link from "next/link";
import { Suspense } from "react";
import { addSavedPage, signOut } from "./actions";
import { SavedPageForm } from "./saved-page-form";
import { SavedPagesMap, type MapPage } from "./saved-pages-map";
import { listSavedPages, type SavedPage } from "@/lib/saved-pages";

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
        <SavedPageForm action={addSavedPage} submitLabel="保存" resetOnSuccess titleOptional />
      </section>

      <Suspense fallback={<p className="text-zinc-500">読み込み中…</p>}>
        <SavedPagesSection />
      </Suspense>
    </main>
  );
}

async function SavedPagesSection() {
  const pages = await listSavedPages();
  // 同じ地名のページは 1 つのピンにまとめる
  const places = new Map<string, MapPage>();
  for (const p of pages) {
    if (p.lat == null || p.lng == null) continue;
    const place = places.get(p.title);
    if (place) {
      place.count += 1;
      place.tags = [...new Set([...place.tags, ...p.tags])];
    } else {
      places.set(p.title, { id: p.title, title: p.title, count: 1, tags: p.tags, lat: p.lat, lng: p.lng });
    }
  }
  const mapPages = [...places.values()];

  return (
    <>
      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">地図</h2>
        <SavedPagesMap pages={mapPages} />
      </section>
      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">
          保存した場所
          {pages.length > 0 && (
            <span className="ml-1 text-base font-normal text-zinc-500">（{pages.length} 件）</span>
          )}
        </h2>
        {pages.length === 0 ? (
          <p className="text-zinc-500">まだ保存した場所はありません。</p>
        ) : (
          <SavedPageList pages={pages} />
        )}
      </section>
    </>
  );
}

function SavedPageList({ pages }: { pages: SavedPage[] }) {
  return (
    <ul className="flex flex-col gap-3">
      {pages.map((page) => (
        <li key={page.id} className="flex flex-col gap-1 rounded-md border border-zinc-200 p-4 dark:border-zinc-800">
          <div className="flex items-baseline justify-between gap-4">
            <Link href={`/places/${encodeURIComponent(page.title)}`} className="text-lg font-medium underline-offset-4 hover:underline">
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
