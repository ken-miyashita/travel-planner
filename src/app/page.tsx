import { Suspense } from "react";
import { AiPanel } from "./ai-panel";
import { Menu } from "./menu";
import { PlanCard } from "./plan-card";
import { PlansProvider } from "./plans";
import { SavedPagesMap, type MapPage } from "./saved-pages-map";
import { SelectedPlacesProvider } from "./selected-places";
import { listSavedPages } from "@/lib/saved-pages";

// 地図画面: ウインドウいっぱいの地図。左上にメニュー、右上に AI チャットボタンを置く（docs/ui-components.md）。
export default function Home() {
  return (
    <main className="fixed inset-0">
      {/* 地図で選んだ場所を、AI パネルでも話題にする。プランは、左の列のプランカードと地図の経路の両方に出す */}
      <SelectedPlacesProvider>
        <PlansProvider>
          <Suspense fallback={<p className="p-6 pt-20 text-zinc-500">読み込み中…</p>}>
            <MapSection />
          </Suspense>
          <PlanCard />
          <Menu />
          <AiPanel />
        </PlansProvider>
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
      place.related_places = [...new Set([...place.related_places, ...p.related_places])];
    } else {
      places.set(p.title, { id: p.title, title: p.title, count: 1, related_places: p.related_places, lat: p.lat, lng: p.lng });
    }
  }

  return <SavedPagesMap pages={[...places.values()]} />;
}
