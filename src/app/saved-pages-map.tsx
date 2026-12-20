"use client";

import { MarkerClusterer } from "@googlemaps/markerclusterer";
import { AdvancedMarker, APIProvider, InfoWindow, Map, useMap } from "@vis.gl/react-google-maps";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

// 地図の 1 ピン = 1 つの場所（同じ地名で保存したページをまとめたもの）
export type MapPage = {
  id: string; // 地名をそのまま使う
  title: string;
  count: number;
  tags: string[];
  lat: number;
  lng: number;
};

const API_KEY = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;
// Advanced Marker には Map ID が要る。未設定なら Google の試用 ID を使う。
const MAP_ID = process.env.NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID || "DEMO_MAP_ID";
const JAPAN = { lat: 36.2, lng: 138.25 };

// 保存した場所を地図にピンで出す。縮小すると近くのピンが件数付きの 1 つにまとまる。
export function SavedPagesMap({ pages }: { pages: MapPage[] }) {
  if (!API_KEY) {
    return (
      <p className="text-amber-700 dark:text-amber-400">
        地図: 環境変数 NEXT_PUBLIC_GOOGLE_MAPS_API_KEY が未設定です
      </p>
    );
  }

  return (
    <APIProvider apiKey={API_KEY} language="ja">
      <div className="h-[420px] w-full overflow-hidden rounded-md">
        <Map mapId={MAP_ID} defaultCenter={JAPAN} defaultZoom={5} gestureHandling="greedy">
          <ClusteredMarkers pages={pages} />
        </Map>
      </div>
    </APIProvider>
  );
}

function ClusteredMarkers({ pages }: { pages: MapPage[] }) {
  const map = useMap();
  const [markers, setMarkers] = useState<Record<string, google.maps.marker.AdvancedMarkerElement>>({});
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const fitted = useRef(false);

  const clusterer = useMemo(() => (map ? new MarkerClusterer({ map }) : null), [map]);

  useEffect(() => {
    if (!clusterer) return;
    clusterer.clearMarkers();
    clusterer.addMarkers(Object.values(markers));
  }, [clusterer, markers]);

  // 地図に付けるのも外すのも同じ effect で行う。外すだけにすると、開発時の StrictMode が
  // effect を「実行 → 後片付け → 再実行」したときに外れたままになり、ピンがまとまらなくなる。
  useEffect(() => {
    if (!clusterer || !map) return;
    clusterer.setMap(map);
    return () => clusterer.setMap(null);
  }, [clusterer, map]);

  // 最初に、すべてのピンが入るように表示範囲を合わせる
  useEffect(() => {
    if (!map || fitted.current || pages.length === 0) return;
    fitted.current = true;
    if (pages.length === 1) {
      map.setCenter({ lat: pages[0].lat, lng: pages[0].lng });
      map.setZoom(12);
      return;
    }
    const bounds = new google.maps.LatLngBounds();
    pages.forEach((p) => bounds.extend({ lat: p.lat, lng: p.lng }));
    map.fitBounds(bounds, 48);
  }, [map, pages]);

  const setMarkerRef = useCallback((marker: google.maps.marker.AdvancedMarkerElement | null, id: string) => {
    setMarkers((prev) => {
      if ((marker && prev[id] === marker) || (!marker && !prev[id])) return prev;
      if (marker) return { ...prev, [id]: marker };
      const next = { ...prev };
      delete next[id];
      return next;
    });
  }, []);

  const selected = pages.find((p) => p.id === selectedId);

  return (
    <>
      {pages.map((page) => (
        <PageMarker key={page.id} page={page} setMarkerRef={setMarkerRef} onSelect={setSelectedId} />
      ))}
      {selected && markers[selected.id] && (
        <InfoWindow anchor={markers[selected.id]} onCloseClick={() => setSelectedId(null)} headerContent={<strong>{selected.title}</strong>}>
          <div className="flex max-w-60 flex-col gap-1 text-sm text-zinc-900">
            <p>保存したページ: {selected.count} 件</p>
            {selected.tags.length > 0 && <p>{selected.tags.join("、")}</p>}
            <Link href={`/places/${encodeURIComponent(selected.title)}`} className="text-blue-700 underline">
              まとめと写真を見る
            </Link>
          </div>
        </InfoWindow>
      )}
    </>
  );
}

// ref のコールバックを固定するために 1 ピンずつ部品に分ける。
// その場で書いた関数を ref に渡すと、描画のたびに登録し直されて再描画が止まらなくなる。
function PageMarker({
  page,
  setMarkerRef,
  onSelect,
}: {
  page: MapPage;
  setMarkerRef: (marker: google.maps.marker.AdvancedMarkerElement | null, id: string) => void;
  onSelect: (id: string) => void;
}) {
  const ref = useCallback(
    (marker: google.maps.marker.AdvancedMarkerElement | null) => setMarkerRef(marker, page.id),
    [setMarkerRef, page.id],
  );
  return (
    <AdvancedMarker
      position={{ lat: page.lat, lng: page.lng }}
      title={page.title}
      ref={ref}
      onClick={() => onSelect(page.id)}
    />
  );
}
