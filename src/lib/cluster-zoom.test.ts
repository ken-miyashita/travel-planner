import { describe, expect, it } from "vitest";
import { easeInOut, fitRect, latLngToWorld, viewAt, worldToLatLng, zoomOfWidth, type View } from "./cluster-zoom";

const corners = (v: View, aspect: number) => {
  const h = v.w / aspect;
  return [
    { x: v.cx - v.w / 2, y: v.cy - h / 2 },
    { x: v.cx + v.w / 2, y: v.cy + h / 2 },
  ];
};

describe("latLngToWorld / worldToLatLng", () => {
  it("往復すると元に戻る", () => {
    const p = latLngToWorld(35.01, 135.77);
    const q = worldToLatLng(p.x, p.y);
    expect(q.lat).toBeCloseTo(35.01, 6);
    expect(q.lng).toBeCloseTo(135.77, 6);
  });
  it("経度 0・緯度 0 は世界の真ん中", () => {
    expect(latLngToWorld(0, 0)).toEqual({ x: 0.5, y: 0.5 });
  });
});

describe("fitRect", () => {
  const viewport = { width: 1000, height: 500 };
  it("範囲の中心に合わせ、横長の範囲は横幅で収める", () => {
    const v = fitRect({ west: 0.4, east: 0.5, north: 0.4, south: 0.401 }, viewport, 0, 20);
    expect(v.cx).toBeCloseTo(0.45);
    expect(v.w).toBeCloseTo(0.1);
  });
  it("縦長の範囲は縦幅で収める", () => {
    const v = fitRect({ west: 0.4, east: 0.401, north: 0.4, south: 0.5 }, viewport, 0, 20);
    expect(v.w).toBeCloseTo(0.2); // 縦 0.1 が高さ 500px に入る → 横は 2 倍
  });
  it("余白の分だけ広く取る", () => {
    const v = fitRect({ west: 0.4, east: 0.5, north: 0.4, south: 0.401 }, viewport, 100, 20);
    expect(v.w).toBeCloseTo((0.1 * 1000) / 800);
  });
  it("同じ位置のピンだけでも maxZoom より寄らない", () => {
    const v = fitRect({ west: 0.4, east: 0.4, north: 0.4, south: 0.4 }, viewport, 48, 15);
    expect(zoomOfWidth(v.w, viewport.width)).toBeCloseTo(15);
  });
});

describe("viewAt", () => {
  const from: View = { cx: 0.5, cy: 0.5, w: 0.2 };
  const to: View = { cx: 0.52, cy: 0.49, w: 0.01 };

  it("t=0 で最初、t=1 で最後の範囲になる", () => {
    expect(viewAt(from, to, 0)).toEqual(from);
    const end = viewAt(from, to, 1);
    expect(end.cx).toBeCloseTo(to.cx);
    expect(end.cy).toBeCloseTo(to.cy);
    expect(end.w).toBeCloseTo(to.w);
  });

  it("ズームの値は時間に比例して変わる", () => {
    const z = (t: number) => zoomOfWidth(viewAt(from, to, t).w, 1000);
    expect(z(0.5) - z(0)).toBeCloseTo(z(1) - z(0.5));
    expect(z(0.25) - z(0)).toBeCloseTo((z(1) - z(0)) / 4);
  });

  it("四隅は、線形補間と同じ直線の上を動く", () => {
    const aspect = 2;
    const [a0, b0] = corners(from, aspect);
    const [a1, b1] = corners(to, aspect);
    for (const t of [0.2, 0.5, 0.8]) {
      const [a, b] = corners(viewAt(from, to, t), aspect);
      // 左上の隅: a0 → a1 の直線上（外積が 0）、かつ右下の隅も b0 → b1 の直線上
      const cross = (p0: { x: number; y: number }, p1: { x: number; y: number }, p: { x: number; y: number }) =>
        (p1.x - p0.x) * (p.y - p0.y) - (p1.y - p0.y) * (p.x - p0.x);
      expect(cross(a0, a1, a)).toBeCloseTo(0, 10);
      expect(cross(b0, b1, b)).toBeCloseTo(0, 10);
    }
  });

  it("ズームが同じ（横移動だけ）なら、中心が一定の速さで動く", () => {
    const v = viewAt({ cx: 0.4, cy: 0.5, w: 0.1 }, { cx: 0.6, cy: 0.5, w: 0.1 }, 0.25);
    expect(v.cx).toBeCloseTo(0.45);
    expect(v.w).toBeCloseTo(0.1);
  });

  it("ズームアウトでも端点に着く", () => {
    const end = viewAt(to, from, 1);
    expect(end.w).toBeCloseTo(from.w);
    expect(end.cx).toBeCloseTo(from.cx);
  });
});

describe("easeInOut", () => {
  it("0 → 0、0.5 → 0.5、1 → 1 で、途中は増え続ける", () => {
    expect(easeInOut(0)).toBe(0);
    expect(easeInOut(0.5)).toBeCloseTo(0.5);
    expect(easeInOut(1)).toBe(1);
    expect(easeInOut(0.3)).toBeLessThan(easeInOut(0.6));
  });
});
