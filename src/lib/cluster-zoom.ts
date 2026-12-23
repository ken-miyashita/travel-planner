// クラスターをクリックしたときの、なめらかなズームの計算。
//
// 地図の「見えている範囲」を、ウェブメルカトル図法の平面（世界全体が 0〜1 の正方形）の
// 長方形として扱う。長方形は、中心 (cx, cy) と横幅 w の 3 つの数で決まる
// （縦幅は、画面の縦横比から決まる）。ズームの値は zoom = log2(画面の幅 px / (256 * w))。
//
// 動かし方: 四隅は、最初の範囲の四隅から、最後の範囲の四隅へ、まっすぐな線の上を動く。
// ただし四隅を同じ割合で動かす（線形補間）と、ズームの速さが後ろほど速くなり、
// 最後に急に寄った感じになる。そこで、四隅が通る道筋はそのままにして、
// 動く速さだけを「拡大率が一定の割合で変わる」ように決める。
//   - 横幅:   w(t) = w0 × (w1 / w0)^t   （ズームの値が時間に比例して変わる）
//   - 中心:   c(t) = c0 + (c1 − c0) × s,  s = (w0 − w(t)) / (w0 − w1)
// s は「横幅が w0 から w1 へどれだけ進んだか」の割合なので、四隅が線形補間と同じ直線の上に乗る。

export type View = { cx: number; cy: number; w: number };
export type WorldRect = { west: number; east: number; north: number; south: number };
export type Viewport = { width: number; height: number };

const TILE_SIZE = 256;

export function latLngToWorld(lat: number, lng: number): { x: number; y: number } {
  const sin = Math.min(Math.max(Math.sin((lat * Math.PI) / 180), -0.9999), 0.9999);
  return {
    x: (lng + 180) / 360,
    y: 0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI),
  };
}

export function worldToLatLng(x: number, y: number): { lat: number; lng: number } {
  return {
    lat: (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI,
    lng: x * 360 - 180,
  };
}

export function zoomOfWidth(w: number, viewportWidthPx: number): number {
  return Math.log2(viewportWidthPx / (TILE_SIZE * w));
}

// rect が、周りに paddingPx の余白を残して画面に収まる最後の範囲。maxZoom より寄らない
export function fitRect(rect: WorldRect, viewport: Viewport, paddingPx: number, maxZoom: number): View {
  const availW = Math.max(viewport.width - 2 * paddingPx, 1);
  const availH = Math.max(viewport.height - 2 * paddingPx, 1);
  const rectW = rect.east - rect.west;
  const rectH = rect.south - rect.north;
  const minW = viewport.width / (TILE_SIZE * 2 ** maxZoom);
  const w = Math.max((rectW * viewport.width) / availW, (rectH * viewport.width) / availH, minW);
  return { cx: (rect.west + rect.east) / 2, cy: (rect.north + rect.south) / 2, w };
}

// 動き始めてからの進み具合 t（0〜1）のときの範囲
export function viewAt(from: View, to: View, t: number): View {
  const w = from.w * (to.w / from.w) ** t;
  const dw = from.w - to.w;
  const s = Math.abs(dw) < 1e-12 ? t : (from.w - w) / dw;
  return {
    cx: from.cx + (to.cx - from.cx) * s,
    cy: from.cy + (to.cy - from.cy) * s,
    w,
  };
}

// 最初と最後をゆっくりにする（時間の進み方）
export function easeInOut(t: number): number {
  return t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
}
