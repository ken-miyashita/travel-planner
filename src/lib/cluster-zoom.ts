// クラスターをクリックしたときの、ズームインの到達点と途中経過の計算（地図の API には触れない）

export type Bounds = { north: number; south: number; east: number; west: number };
export type Camera = { lat: number; lng: number; zoom: number };

const TILE = 256;

function latToY(lat: number): number {
  const s = Math.sin((Math.max(-85, Math.min(85, lat)) * Math.PI) / 180);
  return 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI);
}

function yToLat(y: number): number {
  const n = Math.PI - 2 * Math.PI * y;
  return (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
}

// 範囲全体が、余白（padding px）を残して地図の大きさ（width × height px）に収まる位置とズーム
export function cameraForBounds(bounds: Bounds, width: number, height: number, padding: number, maxZoom: number): Camera {
  let lngSpan = bounds.east - bounds.west;
  if (lngSpan < 0) lngSpan += 360;
  const lngFrac = lngSpan / 360;
  const yTop = latToY(bounds.north);
  const yBottom = latToY(bounds.south);
  const latFrac = yBottom - yTop;
  const availW = Math.max(1, width - padding * 2);
  const availH = Math.max(1, height - padding * 2);
  const zx = lngFrac > 0 ? Math.log2(availW / TILE / lngFrac) : maxZoom;
  const zy = latFrac > 0 ? Math.log2(availH / TILE / latFrac) : maxZoom;
  let lng = bounds.west + lngSpan / 2;
  if (lng > 180) lng -= 360;
  return { lat: yToLat((yTop + yBottom) / 2), lng, zoom: Math.min(zx, zy, maxZoom) };
}

export function easeInOut(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c < 0.5 ? 2 * c * c : 1 - Math.pow(-2 * c + 2, 2) / 2;
}

// 経度は 180 度をまたぐときも近いほうの向きに進む
export function interpolateCamera(from: Camera, to: Camera, t: number): Camera {
  let dLng = to.lng - from.lng;
  if (dLng > 180) dLng -= 360;
  if (dLng < -180) dLng += 360;
  return {
    lat: from.lat + (to.lat - from.lat) * t,
    lng: from.lng + dLng * t,
    zoom: from.zoom + (to.zoom - from.zoom) * t,
  };
}
