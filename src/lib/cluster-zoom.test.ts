import { describe, expect, it } from "vitest";
import { cameraForBounds, easeInOut, interpolateCamera } from "./cluster-zoom";

describe("cameraForBounds", () => {
  it("範囲の真ん中を中心にする", () => {
    const c = cameraForBounds({ north: 10, south: -10, east: 20, west: -20 }, 800, 600, 0, 21);
    expect(c.lat).toBeCloseTo(0, 5);
    expect(c.lng).toBeCloseTo(0, 5);
  });
  it("経度 360 度ぶんが幅 256px に入るのはズーム 0", () => {
    const c = cameraForBounds({ north: 1, south: -1, east: 180, west: -180 }, 256, 256, 0, 21);
    expect(c.zoom).toBeLessThanOrEqual(0.0001);
  });
  it("範囲が狭いほど深くズームし、上限を超えない", () => {
    const wide = cameraForBounds({ north: 1, south: 0, east: 1, west: 0 }, 800, 600, 48, 21);
    const narrow = cameraForBounds({ north: 0.1, south: 0, east: 0.1, west: 0 }, 800, 600, 48, 21);
    expect(narrow.zoom).toBeGreaterThan(wide.zoom);
    const point = cameraForBounds({ north: 0, south: 0, east: 0, west: 0 }, 800, 600, 48, 18);
    expect(point.zoom).toBe(18);
  });
});

describe("easeInOut", () => {
  it("0 と 1 の端と真ん中", () => {
    expect(easeInOut(0)).toBe(0);
    expect(easeInOut(0.5)).toBe(0.5);
    expect(easeInOut(1)).toBe(1);
  });
});

describe("interpolateCamera", () => {
  it("途中の値を返す", () => {
    const c = interpolateCamera({ lat: 0, lng: 0, zoom: 2 }, { lat: 10, lng: 10, zoom: 6 }, 0.5);
    expect(c).toEqual({ lat: 5, lng: 5, zoom: 4 });
  });
  it("180 度をまたぐときは近い向きに進む", () => {
    const c = interpolateCamera({ lat: 0, lng: 170, zoom: 1 }, { lat: 0, lng: -170, zoom: 1 }, 0.5);
    expect(Math.abs(c.lng)).toBeCloseTo(180, 5);
  });
});
