import { Suspense } from "react";
import type { MapPage } from "@/lib/map-page";
import { SavedPagesMap } from "../saved-pages-map";
import { OpenTripUrl } from "../open-trip-url";
import { isUuid } from "@/lib/chat-protocol";
import { listSavedPages } from "@/lib/saved-pages";
import { getTrip } from "@/lib/trips";

// 地図画面の地図。上に重ねるメニュー・プランカード・AI パネルは layout.tsx に置く。
export default function Home({ searchParams }: { searchParams: Promise<{ trip?: string | string[] }> }) {
  return (
    <>
      <Suspense fallback={<p className="p-6 pt-20 text-zinc-500">読み込み中…</p>}>
        <MapSection />
      </Suspense>
      <Suspense fallback={null}>
        <TripFromUrl searchParams={searchParams} />
      </Suspense>
    </>
  );
}

// 再読み込みしたとき（/?trip=旅行の id）は、その旅行を読んで開き直す
async function TripFromUrl({ searchParams }: { searchParams: Promise<{ trip?: string | string[] }> }) {
  const { trip } = await searchParams;
  const found = isUuid(trip) ? await getTrip(trip) : null;
  return <OpenTripUrl initial={found ? { trip: found.trip, plans: found.plans } : null} />;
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
