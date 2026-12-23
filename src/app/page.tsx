import { Suspense } from "react";
import { ChatPanel } from "./chat-panel";
import { Menu } from "./menu";
import { SavedPagesMap, type MapPage } from "./saved-pages-map";
import { SelectedPlacesProvider } from "./selected-places";
import { listSavedPages } from "@/lib/saved-pages";

// メイン画面: ウインドウいっぱいの地図。左上にメニュー、右下に AI チャットのボタンだけを置く。
export default function Home() {
  return (
    <main className="fixed inset-0">
      {/* 地図で選んだ場所を、チャットパネルでも話題にする */}
      <SelectedPlacesProvider>
        <Suspense fallback={<p className="p-6 pt-20 text-zinc-500">読み込み中…</p>}>
          <MapSection />
        </Suspense>
        <Menu />
        <ChatPanel />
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
