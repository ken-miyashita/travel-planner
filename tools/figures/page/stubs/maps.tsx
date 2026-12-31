import { createContext, useContext, useEffect, useReducer, useRef, useState, type ReactNode, type Ref } from "react";
import { latLngToWorld, worldToLatLng } from "@/lib/cluster-zoom";
import { HONSHU, SADO } from "./coastline";

// Google Maps の代わり。@vis.gl/react-google-maps・@googlemaps/markerclusterer と、
// アプリが使っている google.maps の一部だけを、概略の地図で動かす（Google の地図の画像は、図に入れない）。

type Point = { lat: number; lng: number };
type LatLngLike = Point | { lat: () => number; lng: () => number };
type Padding = { top: number; right: number; bottom: number; left: number };

const TILE = 256;

function toPoint(p: LatLngLike): Point {
  return {
    lat: typeof p.lat === "function" ? p.lat() : p.lat,
    lng: typeof p.lng === "function" ? p.lng() : p.lng,
  };
}

class FakeLatLng {
  private point: Point;
  constructor(a: LatLngLike | number, lng?: number) {
    this.point = typeof a === "number" ? { lat: a, lng: lng ?? 0 } : toPoint(a);
  }
  lat() {
    return this.point.lat;
  }
  lng() {
    return this.point.lng;
  }
  toJSON() {
    return this.point;
  }
}

class FakeBounds {
  north = -90;
  south = 90;
  east = -180;
  west = 180;
  extend(p: LatLngLike) {
    const { lat, lng } = toPoint(p);
    this.north = Math.max(this.north, lat);
    this.south = Math.min(this.south, lat);
    this.east = Math.max(this.east, lng);
    this.west = Math.min(this.west, lng);
    return this;
  }
  isEmpty() {
    return this.north < this.south;
  }
  getNorthEast() {
    return new FakeLatLng(this.north, this.east);
  }
  getSouthWest() {
    return new FakeLatLng(this.south, this.west);
  }
}

type Cluster = { position: LatLngLike; content: Node };

class FakeMap {
  private center: Point = { lat: 36.2, lng: 138.25 };
  private zoom = 5;
  private listeners = new Set<() => void>();
  lines = new Set<FakePolyline>();
  clusters: Cluster[] = [];
  constructor(private div: HTMLElement) {}

  getDiv() {
    return this.div;
  }
  getCenter() {
    return new FakeLatLng(this.center);
  }
  getZoom() {
    return this.zoom;
  }
  getRenderingType() {
    return "VECTOR";
  }
  // どの出来事も、地図が変わったときにまとめて知らせる
  addListener(_event: string, listener: () => void) {
    this.listeners.add(listener);
    return { remove: () => void this.listeners.delete(listener) };
  }
  changed() {
    [...this.listeners].forEach((listener) => listener());
  }
  setCenter(p: LatLngLike) {
    this.moveCamera({ center: p });
  }
  panTo(p: LatLngLike) {
    this.moveCamera({ center: p });
  }
  setZoom(zoom: number) {
    this.moveCamera({ zoom });
  }
  moveCamera({ center, zoom }: { center?: LatLngLike; zoom?: number }) {
    if (center) this.center = toPoint(center);
    if (zoom !== undefined) this.zoom = zoom;
    this.changed();
  }
  fitBounds(bounds: FakeBounds, padding: number | Padding = 0) {
    const p = typeof padding === "number" ? { top: padding, right: padding, bottom: padding, left: padding } : padding;
    const nw = latLngToWorld(bounds.north, bounds.west);
    const se = latLngToWorld(bounds.south, bounds.east);
    const width = this.div.clientWidth - p.left - p.right;
    const height = this.div.clientHeight - p.top - p.bottom;
    this.zoom = Math.log2(Math.min(width / (se.x - nw.x), height / (se.y - nw.y)) / TILE);
    const scale = TILE * 2 ** this.zoom;
    this.center = worldToLatLng(
      (nw.x + se.x) / 2 + (p.right - p.left) / 2 / scale,
      (nw.y + se.y) / 2 + (p.bottom - p.top) / 2 / scale,
    );
    this.changed();
  }
  // 地図の枠の左上からの位置（px）
  toPixel(p: LatLngLike) {
    const { lat, lng } = toPoint(p);
    const scale = TILE * 2 ** this.zoom;
    const world = latLngToWorld(lat, lng);
    const center = latLngToWorld(this.center.lat, this.center.lng);
    return {
      x: (world.x - center.x) * scale + this.div.clientWidth / 2,
      y: (world.y - center.y) * scale + this.div.clientHeight / 2,
    };
  }
}

type PolylineOptions = {
  map: FakeMap;
  path: LatLngLike[];
  strokeColor: string;
  strokeWeight: number;
  strokeOpacity: number;
  zIndex: number;
  icons?: unknown[]; // 点線のとき
};

class FakePolyline {
  constructor(public options: PolylineOptions) {
    options.map.lines.add(this);
  }
  setMap(map: FakeMap | null) {
    if (map) return;
    this.options.map.lines.delete(this);
    this.options.map.changed();
  }
}

class FakeOverlayView {
  private map: FakeMap | null = null;
  draw() {}
  getProjection() {
    const map = this.map;
    return map ? { fromLatLngToContainerPixel: (p: LatLngLike) => map.toPixel(p) } : undefined;
  }
  setMap(map: FakeMap | null) {
    this.map = map;
    if (map) setTimeout(() => this.draw(), 0);
  }
}

class FakeAdvancedMarkerElement {
  position: LatLngLike;
  content: Node;
  constructor(options: Cluster) {
    this.position = options.position;
    this.content = options.content;
  }
}

Object.assign(globalThis, {
  google: {
    maps: {
      LatLng: FakeLatLng,
      LatLngBounds: FakeBounds,
      Polyline: FakePolyline,
      OverlayView: FakeOverlayView,
      RenderingType: { VECTOR: "VECTOR" },
      Marker: { MAX_ZINDEX: 1_000_000 },
      marker: { AdvancedMarkerElement: FakeAdvancedMarkerElement },
    },
  },
});

// ---- 図の場面から使う操作（main.tsx） ----

let shownMap: FakeMap | null = null;

export function pixelOf(p: Point) {
  if (!shownMap) return null;
  const { x, y } = shownMap.toPixel(p);
  const div = shownMap.getDiv().getBoundingClientRect();
  return { x: x + div.x, y: y + div.y };
}

export function fitPoints(points: Point[], padding: number | Padding) {
  const bounds = new FakeBounds();
  points.forEach((p) => bounds.extend(p));
  shownMap?.fitBounds(bounds, padding);
}

// まとめピンの見本: 京都市内の 6 か所
export const CLUSTER_SAMPLE = { count: 6, position: { lat: 35.01, lng: 135.77 } };

// ---- @vis.gl/react-google-maps の代わり ----

const MapContext = createContext<FakeMap | null>(null);
const SetMapContext = createContext<(map: FakeMap) => void>(() => {});

export function APIProvider({ children }: { children: ReactNode }) {
  const [map, setMap] = useState<FakeMap | null>(null);
  return (
    <MapContext value={map}>
      <SetMapContext value={setMap}>{children}</SetMapContext>
    </MapContext>
  );
}

export const useMap = () => useContext(MapContext);

// 地図が変わるたびに描き直す
function useRedraw(map: FakeMap | null) {
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    if (!map) return;
    const listener = map.addListener("change", redraw);
    redraw();
    return () => listener.remove();
  }, [map]);
}

function MapView({ children, zoomControl }: { children?: ReactNode; zoomControl?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const setMap = useContext(SetMapContext);
  const map = useMap();
  useRedraw(map);

  useEffect(() => {
    const div = ref.current;
    if (!div) return;
    const created = new FakeMap(div);
    shownMap = created;
    setMap(created);
    const observer = new ResizeObserver(() => created.changed());
    observer.observe(div);
    return () => observer.disconnect();
  }, [setMap]);

  return (
    <div ref={ref} data-map className="absolute inset-0 overflow-hidden bg-[#a9d5e5]">
      {map && <Terrain map={map} />}
      {map?.clusters.map((cluster, i) => <ClusterMarker key={i} map={map} cluster={cluster} />)}
      {map && children}
      <div className="absolute inset-x-2 bottom-[3px] flex justify-between text-[11px] text-zinc-700">
        <span>Google のロゴ</span>
        <span>地図データ ・ 利用規約</span>
      </div>
      {zoomControl !== false && (
        <div className="absolute right-2.5 bottom-7 flex h-[81px] w-10 flex-col items-center justify-around rounded-[3px] bg-white text-2xl text-zinc-600 shadow">
          <span>＋</span>
          <span>－</span>
        </div>
      )}
    </div>
  );
}
export { MapView as Map };

function Terrain({ map }: { map: FakeMap }) {
  const path = (points: LatLngLike[]) =>
    "M" +
    points
      .map((p) => map.toPixel(p))
      .map(({ x, y }) => `${x.toFixed(1)} ${y.toFixed(1)}`)
      .join("L");
  const lines = [...map.lines].map((line) => line.options).sort((a, b) => a.zIndex - b.zIndex);
  return (
    <svg className="absolute inset-0 h-full w-full">
      {[HONSHU, SADO].map((coast, i) => (
        <path
          key={i}
          d={path(coast.map(([lat, lng]) => ({ lat, lng }))) + "Z"}
          fill="#eef0e4"
          stroke="#c3cbb4"
          strokeWidth={1.5}
          strokeLinejoin="round"
        />
      ))}
      {lines.map((line, i) => (
        <path
          key={i}
          d={path(line.path)}
          fill="none"
          stroke={line.strokeColor}
          strokeWidth={line.strokeWeight}
          strokeOpacity={line.icons ? 1 : line.strokeOpacity}
          strokeLinejoin="round"
          strokeDasharray={line.icons ? "6 10" : undefined}
        />
      ))}
    </svg>
  );
}

// マーカーは、下の端の真ん中を、地図の位置に合わせる
function markerStyle(map: FakeMap, position: LatLngLike, zIndex?: number) {
  const { x, y } = map.toPixel(position);
  return { position: "absolute", left: x, top: y, transform: "translate(-50%, -100%)", zIndex } as const;
}

function ClusterMarker({ map, cluster }: { map: FakeMap; cluster: Cluster }) {
  return (
    <div
      data-cluster
      ref={(el) => {
        if (el && !el.firstChild) el.append(cluster.content);
      }}
      style={markerStyle(map, cluster.position, 1)}
    />
  );
}

export function AdvancedMarker({
  position,
  children,
  onClick,
  ref,
  className,
  zIndex,
  title,
}: {
  position: LatLngLike;
  children?: ReactNode;
  onClick?: () => void;
  ref?: Ref<HTMLDivElement>;
  className?: string;
  zIndex?: number;
  title?: string;
}) {
  const map = useMap();
  useRedraw(map);
  if (!map) return null;
  const { lat, lng } = toPoint(position);
  return (
    <div ref={ref} data-marker={`${lat},${lng}`} title={title} onClick={onClick} style={markerStyle(map, position, zIndex)}>
      <div className={className}>{children}</div>
    </div>
  );
}

export function Pin({ background, borderColor, glyphColor }: { background: string; borderColor: string; glyphColor: string }) {
  return (
    <svg width="27" height="37" viewBox="0 0 27 37" className="block">
      <path
        d="M13.5 36C12 28 1 23 1 13.5a12.5 12.5 0 0 1 25 0C26 23 15 28 13.5 36Z"
        fill={background}
        stroke={borderColor}
        strokeWidth="1.5"
      />
      <circle cx="13.5" cy="13.5" r="4.5" fill={glyphColor} />
    </svg>
  );
}

// ---- @googlemaps/markerclusterer の代わり ----

type Renderer = { render: (cluster: typeof CLUSTER_SAMPLE & { markers: unknown[] }) => Cluster };

// ピンはまとめず、見本のまとめピンを 1 つだけ出す
export class MarkerClusterer {
  constructor({ map, renderer }: { map: FakeMap; renderer: Renderer }) {
    map.clusters.push(renderer.render({ ...CLUSTER_SAMPLE, markers: [] }));
  }
  clearMarkers() {}
  addMarkers() {}
  setMap() {}
}
