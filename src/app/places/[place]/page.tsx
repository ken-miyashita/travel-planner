import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getPlaceSummary } from "@/lib/place-summary";
import { listPagesForPlace } from "@/lib/saved-pages";

type PlacePages = Awaited<ReturnType<typeof listPagesForPlace>>;

// 1 つの場所（地名）の概要ページ: AI の要約、元ページの写真、元ページへのリンク
export default function PlacePage({ params }: PageProps<"/places/[place]">) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-8 px-6 py-12">
      <Link href="/" className="text-sm underline">
        ← 地図に戻る
      </Link>
      <Suspense fallback={<p className="text-zinc-500">読み込み中…</p>}>
        <PlaceContent params={params} />
      </Suspense>
    </main>
  );
}

async function PlaceContent({ params }: { params: Promise<{ place: string }> }) {
  const place = decodeURIComponent((await params).place);
  const pages = await listPagesForPlace(place);
  if (pages.length === 0) notFound();

  const photos = pages.flatMap((p) => p.image_urls.map((src) => ({ src, pageUrl: p.url, pageTitle: p.page_title ?? p.url })));

  // 複数のページのタグを重複なしで集め、コメントはページごとに出す
  const tags = [...new Set(pages.flatMap((p) => p.tags))];
  const comments = pages
    .filter((p) => p.comment.trim() !== "")
    .map((p) => ({ id: p.id, comment: p.comment, url: p.url, title: p.page_title ?? p.url }));

  return (
    <>
      <h1 className="text-3xl font-semibold">{place}</h1>

      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-semibold">まとめ</h2>
        <Suspense fallback={<p className="text-zinc-500">AI がまとめています…</p>}>
          <Summary place={place} pages={pages} />
        </Suspense>
      </section>

      {tags.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-lg font-semibold">タグ</h2>
          <ul className="flex flex-wrap gap-2">
            {tags.map((tag) => (
              <li key={tag} className="rounded-full bg-zinc-100 px-3 py-1 text-sm dark:bg-zinc-800">
                {tag}
              </li>
            ))}
          </ul>
        </section>
      )}

      {comments.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-lg font-semibold">コメント</h2>
          <ul className="flex flex-col gap-3">
            {comments.map((c) => (
              <li key={c.id} className="flex flex-col gap-1">
                <p className="leading-7 whitespace-pre-wrap">{c.comment}</p>
                <a href={c.url} target="_blank" rel="noopener noreferrer" className="truncate text-xs text-zinc-500 underline">
                  {c.title}
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}

      {photos.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-lg font-semibold">写真</h2>
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {photos.map((photo) => (
              <li key={photo.src} className="flex flex-col gap-1">
                {/* 写真はコピーせず元のサイトから表示する。next/image は外部ドメインごとの設定が要るので使わない */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={photo.src}
                  alt=""
                  loading="lazy"
                  referrerPolicy="no-referrer"
                  className="aspect-[4/3] w-full rounded-md bg-zinc-100 object-cover dark:bg-zinc-800"
                />
                <a href={photo.pageUrl} target="_blank" rel="noopener noreferrer" className="truncate text-xs text-zinc-500 underline">
                  出典: {photo.pageTitle}
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-semibold">保存したページ（{pages.length} 件）</h2>
        <ul className="flex flex-col gap-2">
          {pages.map((p) => (
            <li key={p.id} className="flex items-baseline justify-between gap-4">
              <a href={p.url} target="_blank" rel="noopener noreferrer" className="break-all text-blue-700 underline dark:text-blue-400">
                {p.page_title ?? p.url}
              </a>
              <Link href={`/pages/${p.id}/edit`} className="shrink-0 text-sm underline">
                編集
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

async function Summary({ place, pages }: { place: string; pages: PlacePages }) {
  const result = await getPlaceSummary(place, pages);
  switch (result.kind) {
    case "ok":
      return <p className="leading-7 whitespace-pre-wrap">{result.summary}</p>;
    case "no-content":
      return (
        <p className="text-zinc-500">
          ページの中身がまだ読み込まれていません。編集画面で「更新」を押すと読み込みます。
        </p>
      );
    case "not-configured":
      return <p className="text-amber-700 dark:text-amber-400">AI が未設定です（ANTHROPIC_API_KEY）。</p>;
    case "error":
      return <p className="text-red-700 dark:text-red-400">要約を作れませんでした（{result.message}）</p>;
  }
}
