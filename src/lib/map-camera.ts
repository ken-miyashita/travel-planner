import { fitRect, latLngToWorld, type View, type Viewport, type WorldRect } from "./cluster-zoom";
import type { FitPadding } from "./plan-route";

// 地図をどこに合わせるかの計算（地図の下端が動く、スマホの配置で使う）

// fitRect の、上下左右で違う余白を取れるもの。余白を除いたところの真ん中に rect が来る
export function fitRectWithin(rect: WorldRect, viewport: Viewport, padding: FitPadding, maxZoom: number): View {
  const { w } = fitRect(rect, viewport, 0, maxZoom);
  const availW = Math.max(viewport.width - padding.left - padding.right, 1);
  const availH = Math.max(viewport.height - padding.top - padding.bottom, 1);
  const width = Math.max(
    w,
    ((rect.east - rect.west) * viewport.width) / availW,
    ((rect.south - rect.north) * viewport.width) / availH,
  );
  const perPx = width / viewport.width;
  return {
    cx: (rect.west + rect.east) / 2 + ((padding.right - padding.left) / 2) * perPx,
    cy: (rect.north + rect.south) / 2 + ((padding.bottom - padding.top) / 2) * perPx,
    w: width,
  };
}

// 地図の中心とズームから、ある位置が画面のどこ（左上からの px）に来るか
export function pointOnScreen(
  point: { lat: number; lng: number },
  center: { lat: number; lng: number },
  zoom: number,
  viewport: Viewport,
): { x: number; y: number } {
  const p = latLngToWorld(point.lat, point.lng);
  const c = latLngToWorld(center.lat, center.lng);
  const scale = 256 * 2 ** zoom;
  return { x: viewport.width / 2 + (p.x - c.x) * scale, y: viewport.height / 2 + (p.y - c.y) * scale };
}
