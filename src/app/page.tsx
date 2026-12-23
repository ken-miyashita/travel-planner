import Link from "next/link";
import { Suspense } from "react";
import { signOut } from "./actions";
import { ChatPanel } from "./chat-panel";
import { SavedPagesMap, type MapPage } from "./saved-pages-map";
import { SelectedPlacesProvider } from "./selected-places";
import { listSavedPages } from "@/lib/saved-pages";

// メイン画面: ウインドウいっぱいの地図。ボタンはすべて左上に並べる（右側は AI と話すパネルが開くので空けておく）。
export default function Home() {
  return (
    <main className="fixed inset-0">
      {/* 地図で選んだ場所を、チャットパネルでも話題にする */}
      <SelectedPlacesProvider>
        <Suspense fallback={<p className="p-6 pt-20 text-zinc-500">読み込み中…</p>}>
          <MapSection />
        </Suspense>
        <div className="absolute top-4 left-4 z-20 flex items-center gap-2">
          <Link
            href="/register"
            className="rounded-full bg-foreground px-5 py-2 text-sm font-medium text-background shadow-lg"
          >
            登録
          </Link>
          <Link
            href="/list"
            className="rounded-full bg-white/90 px-5 py-2 text-sm font-medium text-zinc-800 shadow-lg dark:bg-zinc-900/90 dark:text-zinc-200"
          >
            一覧
          </Link>
          <ChatPanel />
          <Link
            href="/settings/password"
            className="rounded-full bg-white/90 px-3 py-1.5 text-xs text-zinc-700 shadow dark:bg-zinc-900/90 dark:text-zinc-300"
          >
            パスワード変更
          </Link>
          <form action={signOut}>
            <button
              type="submit"
              className="rounded-full bg-white/90 px-3 py-1.5 text-xs text-zinc-700 shadow dark:bg-zinc-900/90 dark:text-zinc-300"
            >
              ログアウト
            </button>
          </form>
        </div>
      </SelectedPlacesProvider>
    </main>
  );
}

async function MapSection() {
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

  return <SavedPagesMap pages={[...places.values()]} />;
}
