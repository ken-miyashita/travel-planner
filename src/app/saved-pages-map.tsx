"use client";

import { MarkerClusterer } from "@googlemaps/markerclusterer";
import { AdvancedMarker, APIProvider, Map, Pin, useMap } from "@vis.gl/react-google-maps";
import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { placePath } from "@/lib/place-path";
import { POPUP_GAP, clampScroll, layoutPopups, sortByY } from "@/lib/popup-layout";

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

// ポップアップ列の位置（左上の「登録」ボタンの下から、画面の下まで）
const COLUMN_LEFT = 16;
const COLUMN_TOP = 64;
const COLUMN_BOTTOM = 16;
const COLUMN_WIDTH = 288;
// ピンの先端から、吹き出し線を結ぶピンの頭までの高さ
const PIN_HEAD_OFFSET = 28;

const COLOR_NORMAL = { background: "#f9a8d4", borderColor: "#f472b6" }; // 薄いピンク
const COLOR_SELECTED = { background: "#ef4444", borderColor: "#b91c1c" }; // 赤

type Point = { x: number; y: number };

// 画面いっぱいの地図。ピンを押すと選び（赤）、もう一度押すと外す（薄いピンク）。
// 選んだ場所のポップアップを左に並べ、吹き出し線でピンと結ぶ。
export function SavedPagesMap({ pages }: { pages: MapPage[] }) {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const toggle = useCallback((id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }, []);

  // 保存し直して場所がなくなったときに、選択も外す
  const selectedPages = useMemo(() => pages.filter((p) => selectedIds.includes(p.id)), [pages, selectedIds]);
  // ホバー中の場所。選んだピンはポップアップに地名が出ているので、ツールチップは出さない
  const hoveredPages = useMemo(
    () => pages.filter((p) => p.id === hoveredId && !selectedIds.includes(p.id)),
    [pages, hoveredId, selectedIds],
  );

  if (!API_KEY) {
    return (
      <p className="p-6 text-amber-700 dark:text-amber-400">
        地図: 環境変数 NEXT_PUBLIC_GOOGLE_MAPS_API_KEY が未設定です
      </p>
    );
  }

  return (
    <APIProvider apiKey={API_KEY} language="ja">
      <div className="absolute inset-0">
        <Map
          mapId={MAP_ID}
          defaultCenter={JAPAN}
          defaultZoom={5}
          gestureHandling="greedy"
          mapTypeControl={false}
          streetViewControl={false}
          fullscreenControl={false}
        >
          <ClusteredMarkers pages={pages} selectedIds={selectedIds} onToggle={toggle} onHover={setHoveredId} />
        </Map>
      </div>
      <HoverTooltip pages={hoveredPages} />
      <PopupLayer selected={selectedPages} onClose={toggle} />
    </APIProvider>
  );
}

function ClusteredMarkers({
  pages,
  selectedIds,
  onToggle,
  onHover,
}: {
  pages: MapPage[];
  selectedIds: string[];
  onToggle: (id: string) => void;
  onHover: (id: string | null) => void;
}) {
  const map = useMap();
  const [markers, setMarkers] = useState<Record<string, google.maps.marker.AdvancedMarkerElement>>({});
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

  return (
    <>
      {pages.map((page) =>
        selectedIds.includes(page.id) ? (
          // 選んだピンはまとめず、いつも単独で出す（吹き出し線の行き先になる）
          <AdvancedMarker
            key={`selected-${page.id}`}
            position={{ lat: page.lat, lng: page.lng }}
            zIndex={1}
            onClick={() => onToggle(page.id)}
          >
            <Pin {...COLOR_SELECTED} glyphColor="#ffffff" />
          </AdvancedMarker>
        ) : (
          <PageMarker key={page.id} page={page} setMarkerRef={setMarkerRef} onToggle={onToggle} onHover={onHover} />
        ),
      )}
    </>
  );
}

// ref のコールバックを固定するために 1 ピンずつ部品に分ける。
// その場で書いた関数を ref に渡すと、描画のたびに登録し直されて再描画が止まらなくなる。
function PageMarker({
  page,
  setMarkerRef,
  onToggle,
  onHover,
}: {
  page: MapPage;
  setMarkerRef: (marker: google.maps.marker.AdvancedMarkerElement | null, id: string) => void;
  onToggle: (id: string) => void;
  onHover: (id: string | null) => void;
}) {
  const ref = useCallback(
    (marker: google.maps.marker.AdvancedMarkerElement | null) => setMarkerRef(marker, page.id),
    [setMarkerRef, page.id],
  );
  // ピンの要素そのものにマウスイベントを付ける（title 属性や React のイベントに頼らない）
  const [marker, setMarker] = useState<google.maps.marker.AdvancedMarkerElement | null>(null);
  const combinedRef = useCallback(
    (m: google.maps.marker.AdvancedMarkerElement | null) => {
      ref(m);
      setMarker(m);
    },
    [ref],
  );
  useEffect(() => {
    if (!marker) return;
    const enter = () => onHover(page.id);
    const leave = () => onHover(null);
    marker.addEventListener("mouseenter", enter);
    marker.addEventListener("mouseleave", leave);
    return () => {
      marker.removeEventListener("mouseenter", enter);
      marker.removeEventListener("mouseleave", leave);
      onHover(null);
    };
  }, [marker, onHover, page.id]);
  return (
    <AdvancedMarker
      position={{ lat: page.lat, lng: page.lng }}
      ref={combinedRef}
      onClick={() => onToggle(page.id)}
    >
      <Pin {...COLOR_NORMAL} glyphColor="#ffffff" />
    </AdvancedMarker>
  );
}

// 地図の上の位置（画面の左上からの px）を、地図の動きに合わせてリアルタイムに求める。
// 地図をパン・ズームしたり、ウインドウの大きさを変えたりするたびに計算し直す。
function useMarkerPoints(pages: MapPage[]): Record<string, Point> {
  const map = useMap();
  const [points, setPoints] = useState<Record<string, Point>>({});
  const overlayRef = useRef<google.maps.OverlayView | null>(null);
  const pagesRef = useRef(pages);

  const update = useCallback(() => {
    const projection = overlayRef.current?.getProjection();
    if (!projection) return;
    const next: Record<string, Point> = {};
    for (const p of pagesRef.current) {
      const px = projection.fromLatLngToContainerPixel(new google.maps.LatLng(p.lat, p.lng));
      if (px) next[p.id] = { x: px.x, y: px.y };
    }
    setPoints(next);
  }, []);

  useEffect(() => {
    if (!map) return;
    const overlay = new google.maps.OverlayView();
    overlay.onAdd = () => {};
    overlay.onRemove = () => {};
    overlay.draw = update;
    overlay.setMap(map);
    overlayRef.current = overlay;

    const listeners = ["bounds_changed", "center_changed", "zoom_changed", "idle", "projection_changed"].map((event) =>
      map.addListener(event, update),
    );
    window.addEventListener("resize", update);
    return () => {
      listeners.forEach((l) => l.remove());
      window.removeEventListener("resize", update);
      overlay.setMap(null);
      overlayRef.current = null;
    };
  }, [map, update]);

  // 選んだ場所が変わったら、すぐ計算し直す
  useEffect(() => {
    pagesRef.current = pages;
    update();
  }, [pages, update]);

  return points;
}

// ピンにマウスを重ねたときの、地名だけのコンパクトなツールチップ
function HoverTooltip({ pages }: { pages: MapPage[] }) {
  const points = useMarkerPoints(pages);
  return (
    <div className="pointer-events-none absolute inset-0 z-20 overflow-hidden">
      {pages.map((page) => {
        const point = points[page.id];
        if (!point) return null;
        return (
          <div
            key={page.id}
            role="tooltip"
            className="absolute max-w-64 truncate whitespace-nowrap rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-sm font-bold text-zinc-900 shadow-lg"
            style={{ left: point.x, top: point.y - PIN_HEAD_OFFSET - 14, transform: "translate(-50%, -100%)" }}
          >
            {page.title}
          </div>
        );
      })}
    </div>
  );
}

// 左に並べるポップアップ列と、ピンとの間の吹き出し線
function PopupLayer({ selected, onClose }: { selected: MapPage[]; onClose: (id: string) => void }) {
  const points = useMarkerPoints(selected);
  const rootRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [scroll, setScroll] = useState(0);

  useLayoutEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const measure = () => setSize({ width: el.clientWidth, height: el.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // 地図の上にあるピンのポップアップほど上に並べる。吹き出しがほとんど交差しない
  const ordered = useMemo(() => sortByY(selected, (id) => points[id]?.y), [selected, points]);

  const available = Math.max(0, size.height - COLUMN_TOP - COLUMN_BOTTOM);
  const layout = layoutPopups(ordered.length, available);
  const offset = clampScroll(scroll, layout.maxScroll);
  const step = layout.height + POPUP_GAP;
  const edgeX = COLUMN_LEFT + COLUMN_WIDTH;

  const scrollBy = (delta: number) => setScroll(clampScroll(offset + delta, layout.maxScroll));

  return (
    <div ref={rootRef} className="pointer-events-none absolute inset-0 z-10 overflow-hidden">
      {ordered.length > 0 && (
        <div
          className="absolute overflow-hidden"
          style={{ left: COLUMN_LEFT, top: COLUMN_TOP, bottom: COLUMN_BOTTOM, width: COLUMN_WIDTH }}
          onWheel={(e) => scrollBy(e.deltaY)}
        >
          {ordered.map((page, i) => (
            <PopupCard
              key={page.id}
              page={page}
              top={i * step - offset}
              height={layout.height}
              onClose={() => onClose(page.id)}
            />
          ))}
          {offset > 0 && (
            <ScrollButton direction="up" onClick={() => scrollBy(-step)} />
          )}
          {offset < layout.maxScroll && (
            <ScrollButton direction="down" onClick={() => scrollBy(step)} />
          )}
        </div>
      )}

      <svg className="absolute inset-0 h-full w-full" aria-hidden>
        {ordered.map((page, i) => {
          const point = points[page.id];
          if (!point) return null;
          const cardMid = COLUMN_TOP + i * step - offset + layout.height / 2;
          const cy = Math.min(Math.max(cardMid, COLUMN_TOP), COLUMN_TOP + available);
          // 底辺を少しカードの中に入れて、カードの枠線を隠し、カードと一体に見せる
          const baseX = edgeX - 2;
          const tip = `${point.x},${point.y - PIN_HEAD_OFFSET}`;
          return (
            <g key={page.id}>
              <polygon points={`${baseX},${cy - 7} ${baseX},${cy + 7} ${tip}`} fill="#ffffff" />
              {/* 縁取りは斜めの 2 辺だけ。カードと接する辺には付けない */}
              <polyline
                points={`${edgeX},${cy - 7} ${tip} ${edgeX},${cy + 7}`}
                fill="none"
                stroke="#d4d4d8"
                strokeWidth={1}
                strokeLinejoin="round"
              />
            </g>
          );
        })}
      </svg>
    </div>
  );
}

function ScrollButton({ direction, onClick }: { direction: "up" | "down"; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={direction === "up" ? "上へスクロール" : "下へスクロール"}
      className={`pointer-events-auto absolute left-1/2 z-10 flex h-7 w-12 -translate-x-1/2 items-center justify-center rounded-full bg-zinc-900/80 text-white shadow ${
        direction === "up" ? "top-1" : "bottom-1"
      }`}
    >
      {direction === "up" ? "▲" : "▼"}
    </button>
  );
}

function PopupCard({
  page,
  top,
  height,
  onClose,
}: {
  page: MapPage;
  top: number;
  height: number;
  onClose: () => void;
}) {
  return (
    <div
      className="pointer-events-auto absolute left-0 flex w-full flex-col gap-1 overflow-hidden rounded-lg border border-zinc-200 bg-white p-3 text-sm text-zinc-900 shadow-lg"
      style={{ top, height }}
    >
      <div className="flex items-start justify-between gap-2">
        <strong className="truncate text-base">{page.title}</strong>
        <button
          type="button"
          onClick={onClose}
          aria-label={`${page.title} を閉じる`}
          className="-mt-1 -mr-1 shrink-0 rounded px-2 py-0.5 text-lg leading-none text-zinc-500 hover:bg-zinc-100"
        >
          ×
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-hidden">
        <p>保存したページ: {page.count} 件</p>
        {page.tags.length > 0 && <p className="text-zinc-600">{page.tags.join("、")}</p>}
      </div>
      <Link href={placePath(page.title)} className="shrink-0 text-blue-700 underline">
        まとめと写真を見る
      </Link>
    </div>
  );
}
