"use client";

import { MarkerClusterer } from "@googlemaps/markerclusterer";
import { AdvancedMarker, APIProvider, Map, Pin, useMap } from "@vis.gl/react-google-maps";
import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { pickClusterTitles } from "@/lib/cluster-titles";
import { easeInOut, fitRect, latLngToWorld, viewAt, worldToLatLng, zoomOfWidth, type View } from "@/lib/cluster-zoom";
import { placePath } from "@/lib/place-path";
import {
  FADE_MS,
  MOVE_MS,
  RESIZE_SETTLE_MS,
  easeToward,
  withExiting,
  type ExitingItem,
} from "@/lib/popup-animation";
import { POPUP_GAP, clampScroll, layoutPopups, sortByY } from "@/lib/popup-layout";
import { PlanRoute, RouteLegend } from "./plan-route";
import { usePlans } from "./plans";
import { useSelectedPlaces } from "./selected-places";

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

// 左の列の位置（左上のメニューボタンの下から、画面の下まで）。上にプランカード、その下にポップアップ列を並べる。
// プランカード（plan-card.tsx）の位置と幅も、これにそろえている
const COLUMN_LEFT = 16;
const COLUMN_TOP = 64;
const COLUMN_BOTTOM = 16;
const COLUMN_WIDTH = 288;
// ピンの先端から、吹き出し線を結ぶピンの頭までの高さ
const PIN_HEAD_OFFSET = 28;

const COLOR_NORMAL = { background: "#fb90c6", borderColor: "#ee5fa6" }; // 少し濃いピンク
const COLOR_SELECTED = { background: "#ef4444", borderColor: "#b91c1c" }; // 赤

type Point = { x: number; y: number };

// ホバー中に出すツールチップ（1 つの場所、またはクラスター）
type TooltipItem = { id: string; lat: number; lng: number; lines: string[] };
type ClusterHover = (item: TooltipItem | null) => void;

// 画面いっぱいの地図。ピンを押すと選び（赤）、もう一度押すと外す（ピンク）。
// 選んだ場所のポップアップを左に並べ、吹き出し線でピンと結ぶ。
// 選んでいる場所は AI パネルでも使うので、共通の親（SelectedPlacesProvider）が持つ。
export function SavedPagesMap({ pages }: { pages: MapPage[] }) {
  const { selectedIds, toggle, highlightedIds, registerPlaceNames } = useSelectedPlaces();
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  // AI の読み上げに出てきた地名を見つけられるよう、ピンの地名をパネルに知らせる
  useEffect(() => {
    registerPlaceNames(pages.map((p) => p.title));
  }, [pages, registerPlaceNames]);

  // 保存し直して場所がなくなったときに、選択も外す
  const selectedPages = useMemo(() => pages.filter((p) => selectedIds.includes(p.id)), [pages, selectedIds]);
  // ホバー中の場所（選んだピンでも、選んでいないピンでも出す）
  const [clusterTip, setClusterTip] = useState<TooltipItem | null>(null);
  const tooltipItems = useMemo<TooltipItem[]>(() => {
    const items = pages
      .filter((p) => p.id === hoveredId)
      .map((p) => ({ id: p.id, lat: p.lat, lng: p.lng, lines: [p.title] }));
    return clusterTip ? [...items, clusterTip] : items;
  }, [pages, hoveredId, clusterTip]);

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
          <ClusteredMarkers
            pages={pages}
            selectedIds={selectedIds}
            highlightedIds={highlightedIds}
            onToggle={toggle}
            onHover={setHoveredId}
            onClusterHover={setClusterTip}
          />
          <PlanRoute />
        </Map>
        <RouteLegend />
      </div>
      <HoverTooltip items={tooltipItems} />
      <PopupLayer selected={selectedPages} onClose={toggle} />
    </APIProvider>
  );
}

function ClusteredMarkers({
  pages,
  selectedIds,
  highlightedIds,
  onToggle,
  onHover,
  onClusterHover,
}: {
  pages: MapPage[];
  selectedIds: string[];
  highlightedIds: string[];
  onToggle: (id: string) => void;
  onHover: (id: string | null) => void;
  onClusterHover: ClusterHover;
}) {
  const map = useMap();
  const [markers, setMarkers] = useState<Record<string, google.maps.marker.AdvancedMarkerElement>>({});
  const fitted = useRef(false);

  // クラスターの描画（コールバック）から、最新のピンと場所を読むための参照
  const markersRef = useRef(markers);
  const pagesRef = useRef(pages);
  useEffect(() => {
    markersRef.current = markers;
    pagesRef.current = pages;
  }, [markers, pages]);

  // クラスターに含まれるピンから、場所の名前を引く
  const titlesOf = useCallback((members: unknown[] | undefined) => {
    const ids = new Set(
      Object.entries(markersRef.current)
        .filter(([, m]) => members?.includes(m))
        .map(([id]) => id),
    );
    return pagesRef.current.filter((p) => ids.has(p.id)).map((p) => p.title);
  }, []);

  const clusterer = useMemo(
    // titlesOf は ref を読むが、読むのはクラスターにマウスを重ねたとき（描画中ではない）
    () =>
      map
        ? new MarkerClusterer({
            map,
            // eslint-disable-next-line react-hooks/refs
            renderer: createClusterRenderer(titlesOf, onClusterHover),
            onClusterClick: (_event, cluster, m) => {
              if (!cluster.bounds) return;
              const members = (cluster.markers ?? []) as google.maps.marker.AdvancedMarkerElement[];
              startZoomAnim(m, cluster.bounds, () => pulseMarkers(members));
            },
          })
        : null,
    [map, titlesOf, onClusterHover],
  );

  // 動かしている最中に人が地図を触ったら、アニメを止める
  useEffect(() => {
    if (!map) return;
    const stop = cancelZoomAnim;
    const ls = [map.addListener("dragstart", stop)];
    const div = map.getDiv();
    div.addEventListener("wheel", stop, { passive: true });
    return () => {
      ls.forEach((l) => l.remove());
      div.removeEventListener("wheel", stop);
      cancelZoomAnim();
    };
  }, [map]);

  // 地図が動いてクラスターが作り直されると mouseleave が来ないことがあるので、ツールチップを消す
  useEffect(() => {
    if (!map) return;
    const l = map.addListener("zoom_changed", () => onClusterHover(null));
    return () => l.remove();
  }, [map, onClusterHover]);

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
      {pages.map((page) => (
        // 選んだピンも選んでいないピンも、位置関係だけでまとめる
        <PageMarker
          key={page.id}
          page={page}
          selected={selectedIds.includes(page.id)}
          highlighted={highlightedIds.includes(page.id)}
          setMarkerRef={setMarkerRef}
          onToggle={onToggle}
          onHover={onHover}
        />
      ))}
    </>
  );
}

// 動いている最中のズームのアニメ（画面に地図は 1 つだけなので、モジュールで持つ）
let zoomAnim: { cancel: () => void } | null = null;
function cancelZoomAnim() {
  zoomAnim?.cancel();
  zoomAnim = null;
}

function startZoomAnim(map: google.maps.Map, bounds: google.maps.LatLngBounds, onDone: () => void) {
  cancelZoomAnim();
  zoomAnim = animateToBounds(map, bounds, onDone);
}

const PULSE_CYCLE_MS = 1000;
const PULSE_CYCLES = 5;
const PULSE_MAX_SCALE = 2.5;

// ズームが終わったあと、クラスターに含まれていたピンを 5 秒間（1 秒周期で 5 周期）、1 倍から 2.5 倍まで拡大縮小させる。
// 選択の状態（色）は変えない。色やクラスではなく Web Animations API で大きさだけ動かすので、
// ピンの描画や、AI の読み上げで脈打つ動き（.pin-pulse。マーカー本体に付く）と干渉しない。
// ピンの先は動かさないよう、拡大の中心はピンの下端にする。
function pulseMarkers(markers: google.maps.marker.AdvancedMarkerElement[]) {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  for (const marker of markers) {
    const el = marker.content as HTMLElement | null;
    if (!el || typeof el.animate !== "function") continue;
    startPulse(marker, el);
  }
}

const PULSE_WAIT_MAX_MS = 3000;

// ズームが終わった時点では、クラスターを作り直す処理がまだ終わらず、ピンが地図（DOM）に戻っていないことがある
// （描画の遅い iPad で起きた）。DOM から外れている要素のアニメは始まらず、あとで戻しても再開しないので、
// ピンが地図に戻って DOM につながるまで待ってから動かす。
function startPulse(marker: google.maps.marker.AdvancedMarkerElement, el: HTMLElement) {
  const begin = performance.now();
  const tryStart = () => {
    if (marker.map && el.isConnected) {
      el.animate(
        [
          { transform: "scale(1)", transformOrigin: "50% 100%" },
          { transform: `scale(${PULSE_MAX_SCALE})`, transformOrigin: "50% 100%" },
          { transform: "scale(1)", transformOrigin: "50% 100%" },
        ],
        { duration: PULSE_CYCLE_MS, iterations: PULSE_CYCLES, easing: "ease-in-out" },
      );
      return;
    }
    if (performance.now() - begin < PULSE_WAIT_MAX_MS) requestAnimationFrame(tryStart);
  };
  tryStart();
}

const ZOOM_DURATION_MS = 800;
const ZOOM_MAX = 17;
const ZOOM_PADDING_PX = 48;

// クラスターのピンが全部入る範囲まで、なめらかにズームする。計算の考え方は src/lib/cluster-zoom.ts。
// 「視差効果を減らす」設定のときは、アニメなしで fitBounds する。
function animateToBounds(
  map: google.maps.Map,
  bounds: google.maps.LatLngBounds,
  onDone: () => void,
): { cancel: () => void } {
  // fitBounds で動かすときは、動きが止まった（idle）ところで終わりとする
  const fitThenDone = () => {
    map.fitBounds(bounds, ZOOM_PADDING_PX);
    const l = map.addListener("idle", () => {
      l.remove();
      onDone();
    });
    return { cancel: () => l.remove() };
  };
  const div = map.getDiv();
  const viewport = { width: div.clientWidth, height: div.clientHeight };
  const current = map.getBounds();
  if (
    !current ||
    viewport.width === 0 ||
    viewport.height === 0 ||
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  ) {
    return fitThenDone();
  }

  // 今の表示範囲（四隅のうち左上と右下）を世界の平面の位置にする
  const nw = latLngToWorld(current.getNorthEast().lat(), current.getSouthWest().lng());
  const se = latLngToWorld(current.getSouthWest().lat(), current.getNorthEast().lng());
  const from: View = { cx: (nw.x + se.x) / 2, cy: (nw.y + se.y) / 2, w: se.x - nw.x };
  if (!(from.w > 0)) return fitThenDone();
  const bn = latLngToWorld(bounds.getNorthEast().lat(), bounds.getSouthWest().lng());
  const bs = latLngToWorld(bounds.getSouthWest().lat(), bounds.getNorthEast().lng());
  const to = fitRect({ west: bn.x, east: bs.x, north: bn.y, south: bs.y }, viewport, ZOOM_PADDING_PX, ZOOM_MAX);

  let frame = 0;
  const start = performance.now();
  const step = (now: number) => {
    const t = Math.min((now - start) / ZOOM_DURATION_MS, 1);
    const v = viewAt(from, to, easeInOut(t));
    map.moveCamera({ center: worldToLatLng(v.cx, v.cy), zoom: zoomOfWidth(v.w, viewport.width) });
    if (t < 1) frame = requestAnimationFrame(step);
    else onDone();
  };
  frame = requestAnimationFrame(step);
  return { cancel: () => cancelAnimationFrame(frame) };
}

// クラスターの描画。標準の見た目だと「Cluster of N markers」という小さな標準ツールチップが出るので、
// 自前の要素で描き、ホバーでこのアプリのツールチップを出す。
// ツールチップの地名は pickClusterTitles（重複を除き、文字コード順の先頭 3 つ）で決める。
function createClusterRenderer(titlesOf: (members: unknown[] | undefined) => string[], onClusterHover: ClusterHover) {
  return {
    render: ({
      count,
      position,
      markers: members,
    }: {
      count: number;
      position: google.maps.LatLng | google.maps.LatLngLiteral;
      markers?: unknown[];
    }) => {
      const el = document.createElement("div");
      el.textContent = String(count);
      el.style.cssText =
        "display:flex;align-items:center;justify-content:center;width:44px;height:44px;border-radius:9999px;" +
        "background:#2563eb;color:#fff;font-weight:700;font-size:14px;border:3px solid rgba(255,255,255,.9);" +
        "box-shadow:0 1px 4px rgba(0,0,0,.4);cursor:pointer";
      const latLng = new google.maps.LatLng(position);
      el.addEventListener("mouseenter", () =>
        onClusterHover({
          id: `cluster-${latLng.lat()}-${latLng.lng()}`,
          lat: latLng.lat(),
          lng: latLng.lng(),
          lines: pickClusterTitles(titlesOf(members)),
        }),
      );
      el.addEventListener("mouseleave", () => onClusterHover(null));
      return new google.maps.marker.AdvancedMarkerElement({
        position: latLng,
        content: el,
        zIndex: Number(google.maps.Marker.MAX_ZINDEX) + count,
      });
    },
  };
}

// ピンの要素そのものにマウスイベントを付ける（title 属性や React のイベントに頼らない）。
// ref に渡すコールバックを返す。
function useHoverRef(
  inner: ((marker: google.maps.marker.AdvancedMarkerElement | null) => void) | null,
  id: string,
  onHover: (id: string | null) => void,
) {
  const [marker, setMarker] = useState<google.maps.marker.AdvancedMarkerElement | null>(null);
  const combinedRef = useCallback(
    (m: google.maps.marker.AdvancedMarkerElement | null) => {
      inner?.(m);
      setMarker(m);
    },
    [inner],
  );
  useEffect(() => {
    if (!marker) return;
    const enter = () => onHover(id);
    const leave = () => onHover(null);
    marker.addEventListener("mouseenter", enter);
    marker.addEventListener("mouseleave", leave);
    return () => {
      marker.removeEventListener("mouseenter", enter);
      marker.removeEventListener("mouseleave", leave);
      onHover(null);
    };
  }, [marker, onHover, id]);
  return combinedRef;
}

// ref のコールバックを固定するために 1 ピンずつ部品に分ける。
// その場で書いた関数を ref に渡すと、描画のたびに登録し直されて再描画が止まらなくなる。
function PageMarker({
  page,
  selected,
  highlighted,
  setMarkerRef,
  onToggle,
  onHover,
}: {
  page: MapPage;
  selected: boolean;
  highlighted: boolean;
  setMarkerRef: (marker: google.maps.marker.AdvancedMarkerElement | null, id: string) => void;
  onToggle: (id: string) => void;
  onHover: (id: string | null) => void;
}) {
  const ref = useCallback(
    (marker: google.maps.marker.AdvancedMarkerElement | null) => setMarkerRef(marker, page.id),
    [setMarkerRef, page.id],
  );
  const combinedRef = useHoverRef(ref, page.id, onHover);
  return (
    <AdvancedMarker
      position={{ lat: page.lat, lng: page.lng }}
      zIndex={selected ? 1 : undefined}
      ref={combinedRef}
      onClick={() => onToggle(page.id)}
      // AI が読み上げている地名のピンは、色を変えずに大きさを脈打たせる（globals.css の .pin-pulse）。
      // Pin はマーカーの中身を入れ替えるので、Pin を包むのではなく、中身を包む要素に付ける
      className={highlighted ? "pin-pulse" : undefined}
    >
      <Pin {...(selected ? COLOR_SELECTED : COLOR_NORMAL)} glyphColor="#ffffff" />
    </AdvancedMarker>
  );
}

// 地図の上の位置（画面の左上からの px）を、地図の動きに合わせてリアルタイムに求める。
// 地図をパン・ズームしたり、ウインドウの大きさを変えたりするたびに計算し直す。
function useMarkerPoints(pages: { id: string; lat: number; lng: number }[]): Record<string, Point> {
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
function HoverTooltip({ items }: { items: TooltipItem[] }) {
  const points = useMarkerPoints(items);
  return (
    <div className="pointer-events-none absolute inset-0 z-20 overflow-hidden">
      {items.map((item) => {
        const point = points[item.id];
        if (!point) return null;
        return (
          <div
            key={item.id}
            role="tooltip"
            className="absolute max-w-64 whitespace-nowrap rounded-lg border border-zinc-300 bg-zinc-200 px-3 py-1.5 text-sm font-bold text-zinc-900 shadow-lg"
            style={{ left: point.x, top: point.y - PIN_HEAD_OFFSET - 14, transform: "translate(-50%, -100%)" }}
          >
            {item.lines.map((line) => (
              <div key={line} className="truncate">
                {line}
              </div>
            ))}
          </div>
        );
      })}
    </div>
  );
}


type Anim = { top: number; height: number; opacity: number };

// 目標の値へなめらかに近づけた「いま見せる値」を返す。値が変わるたびに少しずつ動かす（requestAnimationFrame）。
// 新しく現れたものは、目標の位置・大きさで透明から始める（位置はスライドさせない）。
function useAnimated(targets: Record<string, Anim>): Record<string, Anim> {
  const [display, setDisplay] = useState<Record<string, Anim>>({});
  const curRef = useRef<Record<string, Anim>>({});
  const targetsRef = useRef(targets);
  const rafRef = useRef<number | null>(null);
  const lastRef = useRef(0);

  useEffect(() => {
    targetsRef.current = targets;
    if (rafRef.current !== null) return;

    const tick = (now: number) => {
      const dt = lastRef.current ? Math.min(now - lastRef.current, 64) : 16;
      lastRef.current = now;
      const cur = curRef.current;
      const goal = targetsRef.current;
      const next: Record<string, Anim> = {};
      let changed = false;
      for (const id of Object.keys(goal)) {
        const t = goal[id];
        const c = cur[id] ?? { top: t.top, height: t.height, opacity: 0 };
        const n = {
          top: easeToward(c.top, t.top, dt),
          height: easeToward(c.height, t.height, dt),
          opacity: easeToward(c.opacity, t.opacity, dt, 0.01),
        };
        if (!cur[id] || n.top !== c.top || n.height !== c.height || n.opacity !== c.opacity) changed = true;
        next[id] = n;
      }
      if (Object.keys(cur).length !== Object.keys(next).length) changed = true;
      curRef.current = next;
      if (changed) {
        setDisplay(next);
        rafRef.current = requestAnimationFrame(tick);
      } else {
        rafRef.current = null;
        lastRef.current = 0;
      }
    };
    rafRef.current = requestAnimationFrame(tick);
  });

  useEffect(
    () => () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    },
    [],
  );

  // 動きがまだ始まっていないもの（追加の直後）は、目標の位置で透明にしておく
  const result: Record<string, Anim> = {};
  for (const id of Object.keys(targets)) {
    result[id] = display[id] ?? { ...targets[id], opacity: 0 };
  }
  return result;
}

// 左に並べるポップアップ列と、ピンとの間の吹き出し線。
// 増えるとき: まず既存のものが動いて場所をあけ、そこへ新しいものがフェードインする。
// 減るとき: まずフェードアウトし、そのあとで残りが詰める。
// ウインドウの大きさが変わったとき: 大きさが落ち着いてから新しいレイアウトへなめらかに動く。
function PopupLayer({ selected, onClose }: { selected: MapPage[]; onClose: (id: string) => void }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [layoutHeight, setLayoutHeight] = useState(0);
  const [scroll, setScroll] = useState(0);
  // 消えている途中のもの（フェードアウトが終わるまで場所をあけておく）
  const [exiting, setExiting] = useState<Record<string, ExitingItem<MapPage>>>({});
  // 場所をあけ終わって、見せてよくなったもの
  const [shown, setShown] = useState<string[]>([]);
  const prevRef = useRef<MapPage[]>([]);
  const timers = useRef<{ enter: Record<string, number>; exit: Record<string, number> }>({ enter: {}, exit: {} });

  // 消えている途中のピンにも吹き出し線がつながっているので、位置を追い続ける
  const tracked = useMemo(
    () => [...selected, ...Object.values(exiting).map((e) => e.item).filter((p) => !selected.some((s) => s.id === p.id))],
    [selected, exiting],
  );
  const points = useMarkerPoints(tracked);

  useLayoutEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const measure = () => setSize({ width: el.clientWidth, height: el.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // ウインドウの大きさが変わっている間は動かさず、落ち着いてから新しい高さでレイアウトする（最初だけすぐ）
  useEffect(() => {
    if (size.height === layoutHeight) return;
    const timer = window.setTimeout(() => setLayoutHeight(size.height), layoutHeight === 0 ? 0 : RESIZE_SETTLE_MS);
    return () => window.clearTimeout(timer);
  }, [size.height, layoutHeight]);

  // 地図の上にあるピンのポップアップほど上に並べる。吹き出しがほとんど交差しない
  const ordered = useMemo(() => sortByY(selected, (id) => points[id]?.y), [selected, points]);

  // 増えた・減ったものを見つけて、アニメーションの段取りを進める
  useEffect(() => {
    const t = timers.current;
    const prev = prevRef.current;
    const nowIds = new Set(ordered.map((p) => p.id));
    const prevIds = new Set(prev.map((p) => p.id));
    prevRef.current = ordered;

    const removed = prev.map((item, index) => ({ item, index })).filter(({ item }) => !nowIds.has(item.id));
    const added = ordered.filter((p) => !prevIds.has(p.id));

    for (const { item, index } of removed) {
      window.clearTimeout(t.enter[item.id]);
      delete t.enter[item.id];
      setShown((s) => s.filter((id) => id !== item.id));
      setExiting((e) => ({ ...e, [item.id]: { item, index } }));
      // フェードアウトが終わったら、列から外して残りを詰める
      t.exit[item.id] = window.setTimeout(() => {
        delete t.exit[item.id];
        setExiting((e) => {
          const rest = { ...e };
          delete rest[item.id];
          return rest;
        });
      }, FADE_MS);
    }
    for (const page of added) {
      if (t.exit[page.id] !== undefined) {
        // フェードアウトの途中で選び直された。そのまま戻す
        window.clearTimeout(t.exit[page.id]);
        delete t.exit[page.id];
        setExiting((e) => {
          const rest = { ...e };
          delete rest[page.id];
          return rest;
        });
        setShown((s) => [...s, page.id]);
      } else {
        // まず場所をあけて、動き終わるころにフェードインさせる
        t.enter[page.id] = window.setTimeout(() => {
          delete t.enter[page.id];
          setShown((s) => (s.includes(page.id) ? s : [...s, page.id]));
        }, MOVE_MS);
      }
    }
  }, [ordered]);

  useEffect(() => {
    const t = timers.current;
    return () => {
      Object.values(t.enter).forEach((id) => window.clearTimeout(id));
      Object.values(t.exit).forEach((id) => window.clearTimeout(id));
      t.enter = {};
      t.exit = {};
    };
  }, []);

  const rows = useMemo(() => withExiting(ordered, Object.values(exiting)), [ordered, exiting]);
  // カードごとの、中身に必要な高さ（PopupCard が測って知らせる）
  const [natural, setNatural] = useState<Record<string, number>>({});
  const onMeasure = useCallback((id: string, h: number) => {
    setNatural((prev) => (prev[id] === h ? prev : { ...prev, [id]: h }));
  }, []);

  // プランカードが出ていれば、その下から並べる
  const { planCardHeight } = usePlans();
  const columnTop = COLUMN_TOP + (planCardHeight > 0 ? planCardHeight + POPUP_GAP : 0);
  const available = Math.max(0, layoutHeight - columnTop - COLUMN_BOTTOM);
  const layout = layoutPopups(rows.length, available);
  const heights = rows.map((row) => Math.min(natural[row.item.id] ?? layout.height, layout.height));
  const contentHeight = heights.reduce((sum, h) => sum + h, 0) + Math.max(0, rows.length - 1) * POPUP_GAP;
  const maxScroll = Math.max(0, contentHeight - available);
  const offset = clampScroll(scroll, maxScroll);
  const step = (heights.length > 0 ? Math.max(...heights) : layout.height) + POPUP_GAP;
  const edgeX = COLUMN_LEFT + COLUMN_WIDTH;

  // 各カードの高さは、中身に必要な高さ（測った値）。列に収まらないときだけ、縮めた高さを上限にする
  const targets: Record<string, Anim> = {};
  let nextTop = 0;
  rows.forEach((row) => {
    const height = Math.min(natural[row.item.id] ?? layout.height, layout.height);
    targets[row.item.id] = {
      top: nextTop - offset,
      height,
      opacity: !row.exiting && shown.includes(row.item.id) ? 1 : 0,
    };
    nextTop += height + POPUP_GAP;
  });
  const anim = useAnimated(targets);

  const scrollBy = (delta: number) => setScroll(clampScroll(offset + delta, maxScroll));

  return (
    <div ref={rootRef} className="pointer-events-none absolute inset-0 z-10 overflow-hidden">
      {rows.length > 0 && (
        <div
          className="absolute overflow-hidden"
          style={{ left: COLUMN_LEFT, top: columnTop, bottom: COLUMN_BOTTOM, width: COLUMN_WIDTH }}
          onWheel={(e) => scrollBy(e.deltaY)}
        >
          {rows.map((row) => {
            const a = anim[row.item.id];
            return (
              <PopupCard
                key={row.item.id}
                page={row.item}
                top={a.top}
                height={a.height}
                opacity={a.opacity}
                interactive={!row.exiting}
                onMeasure={(h) => onMeasure(row.item.id, h)}
                onClose={() => onClose(row.item.id)}
              />
            );
          })}
          <ScrollButton direction="up" visible={offset > 0} onClick={() => scrollBy(-step)} />
          <ScrollButton direction="down" visible={offset < maxScroll} onClick={() => scrollBy(step)} />
        </div>
      )}

      <svg className="absolute inset-0 h-full w-full" aria-hidden>
        {rows.map((row) => {
          const point = points[row.item.id];
          const a = anim[row.item.id];
          if (!point || a.opacity <= 0) return null;
          const cardMid = columnTop + a.top + a.height / 2;
          const cy = Math.min(Math.max(cardMid, columnTop), columnTop + available);
          // 底辺を少しカードの中に入れて、カードの枠線を隠し、カードと一体に見せる
          const baseX = edgeX - 2;
          const tip = `${point.x},${point.y - PIN_HEAD_OFFSET}`;
          return (
            <g key={row.item.id} opacity={a.opacity}>
              <polygon points={`${baseX},${cy - 7} ${baseX},${cy + 7} ${tip}`} fill="#e4e4e7" />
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

function ScrollButton({
  direction,
  visible,
  onClick,
}: {
  direction: "up" | "down";
  visible: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      tabIndex={visible ? 0 : -1}
      aria-label={direction === "up" ? "上へスクロール" : "下へスクロール"}
      className={`absolute left-1/2 z-10 flex h-7 w-12 -translate-x-1/2 items-center justify-center rounded-full bg-zinc-900/80 text-white shadow transition-opacity duration-300 ${
        visible ? "pointer-events-auto opacity-100" : "pointer-events-none opacity-0"
      } ${direction === "up" ? "top-1" : "bottom-1"}`}
    >
      {direction === "up" ? "▲" : "▼"}
    </button>
  );
}

function PopupCard({
  page,
  top,
  height,
  opacity,
  interactive,
  onMeasure,
  onClose,
}: {
  page: MapPage;
  top: number;
  height: number;
  opacity: number;
  interactive: boolean;
  onMeasure: (height: number) => void;
  onClose: () => void;
}) {
  // 中身に必要な高さを測って知らせる（上下の枠線と余白の 26px を足す）
  const innerRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = innerRef.current;
    if (!el) return;
    const report = () => onMeasure(Math.ceil(el.getBoundingClientRect().height) + 26);
    report();
    const observer = new ResizeObserver(report);
    observer.observe(el);
    return () => observer.disconnect();
  }, [onMeasure]);

  return (
    <div
      className={`absolute left-0 w-full overflow-hidden rounded-lg border border-zinc-300 bg-zinc-200 p-3 text-sm text-zinc-900 shadow-lg ${
        interactive ? "pointer-events-auto" : "pointer-events-none"
      }`}
      style={{ top, height, opacity }}
    >
      <div ref={innerRef} className="flex flex-col gap-1">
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
      <div>
        <p>保存したページ: {page.count} 件</p>
        {page.tags.length > 0 && <p className="text-zinc-600">{page.tags.join("、")}</p>}
      </div>
      <Link href={placePath(page.title)} className="text-blue-700 underline">
        まとめと写真を見る
      </Link>
      </div>
    </div>
  );
}
