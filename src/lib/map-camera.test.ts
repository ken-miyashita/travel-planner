import { describe, expect, it } from "vitest";
import { latLngToWorld, worldToLatLng, zoomOfWidth } from "./cluster-zoom";
import { fitRectWithin, pointOnScreen } from "./map-camera";
import { fitPaddingFor } from "./plan-route";

describe("fitRectWithin", () => {
  const nw = { lat: 36.9, lng: 136.65 };
  const se = { lat: 35.68, lng: 139.77 };
  const a = latLngToWorld(nw.lat, nw.lng);
  const b = latLngToWorld(se.lat, se.lng);
  const rect = { west: a.x, east: b.x, north: a.y, south: b.y };

  it.each([
    [412, 430],
    [360, 300],
    [915, 165],
  ])("経路の両端が、余白を除いた範囲に入る（%i×%i）", (width, height) => {
    const viewport = { width, height };
    const padding = fitPaddingFor({ top: 76, right: 28, bottom: 96, left: 28 }, width, height);
    const v = fitRectWithin(rect, viewport, padding, 15);
    const center = worldToLatLng(v.cx, v.cy);
    const zoom = zoomOfWidth(v.w, width);
    for (const p of [nw, se]) {
      const at = pointOnScreen(p, center, zoom, viewport);
      expect(at.x).toBeGreaterThanOrEqual(padding.left - 0.01);
      expect(at.x).toBeLessThanOrEqual(width - padding.right + 0.01);
      expect(at.y).toBeGreaterThanOrEqual(padding.top - 0.01);
      expect(at.y).toBeLessThanOrEqual(height - padding.bottom + 0.01);
    }
  });

  it("1 点だけなら、決めた拡大率より寄らない", () => {
    const v = fitRectWithin({ west: a.x, east: a.x, north: a.y, south: a.y }, { width: 412, height: 430 }, { top: 0, right: 0, bottom: 0, left: 0 }, 15);
    expect(zoomOfWidth(v.w, 412)).toBeCloseTo(15);
  });
});
