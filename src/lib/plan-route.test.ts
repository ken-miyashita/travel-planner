import { describe, expect, it } from "vitest";
import type { Leg, Plan } from "./plan";
import { DAY_COLORS, arcPoints, dayColor, isStraightFallback, legLine, legLineShape, legShape, usesTransitous } from "./plan-route";

describe("dayColor", () => {
  it("日ごとに色を変え、足りなければ最初から繰り返す", () => {
    expect(dayColor(0)).toBe(DAY_COLORS[0]);
    expect(dayColor(1)).not.toBe(dayColor(0));
    expect(dayColor(DAY_COLORS.length)).toBe(DAY_COLORS[0]);
  });
});

describe("legShape", () => {
  it("車は実線、電車は点線、飛行機は弧", () => {
    expect(legShape("car")).toBe("solid");
    expect(legShape("rental_car")).toBe("solid");
    expect(legShape("train")).toBe("dashed");
    expect(legShape("plane")).toBe("arc");
  });
});

describe("arcPoints", () => {
  const from = { lat: 35, lng: 139 };
  const to = { lat: 33, lng: 130 };

  it("出発で始まり、到着で終わる", () => {
    const points = arcPoints(from, to, 10);
    expect(points).toHaveLength(11);
    expect(points[0]).toEqual(from);
    expect(points[10].lat).toBeCloseTo(to.lat);
    expect(points[10].lng).toBeCloseTo(to.lng);
  });

  it("中ほどは、2 点を結ぶ直線からずれる", () => {
    const mid = arcPoints(from, to, 10)[5];
    const straight = { lat: (from.lat + to.lat) / 2, lng: (from.lng + to.lng) / 2 };
    expect(Math.hypot(mid.lat - straight.lat, mid.lng - straight.lng)).toBeGreaterThan(0.5);
  });
});

describe("legLine", () => {
  const path = [
    { lat: 35, lng: 139 },
    { lat: 34, lng: 135 },
    { lat: 33, lng: 130 },
  ];

  it("車と電車は、経路の点をそのまま使う", () => {
    expect(legLine("car", path)).toBe(path);
    expect(legLine("train", path)).toBe(path);
  });

  it("飛行機は、出発と到着を結ぶ弧にする", () => {
    const line = legLine("plane", path);
    expect(line.length).toBeGreaterThan(path.length);
    expect(line[0]).toEqual(path[0]);
  });
});

const routeLeg = (mode: Leg["mode"], pathSource?: Leg["pathSource"]): Leg => ({
  from: "横浜駅",
  to: "金沢駅",
  mode,
  minutes: 180,
  yen: 15000,
  source: "ai_estimate",
  path: [
    { lat: 35.46, lng: 139.62 },
    { lat: 36.578, lng: 136.648 },
  ],
  ...(pathSource ? { pathSource } : {}),
});

describe("isStraightFallback", () => {
  it("車や電車で、経路が見つからず直線のときだけ true", () => {
    expect(isStraightFallback(routeLeg("car", "routes_api"))).toBe(false);
    expect(isStraightFallback(routeLeg("train", "transitous"))).toBe(false);
    expect(isStraightFallback(routeLeg("train", "straight"))).toBe(true);
    expect(isStraightFallback(routeLeg("rental_car", "straight"))).toBe(true);
  });

  it("段階 4 より前に保存したプラン（出どころがない）も直線", () => {
    expect(isStraightFallback(routeLeg("car"))).toBe(true);
  });

  it("飛行機は弧で描くので、直線とは言わない", () => {
    expect(isStraightFallback(routeLeg("plane", "straight"))).toBe(false);
  });
});

describe("usesTransitous", () => {
  const plan = (legs: Leg[]): Plan => ({ id: "p", tripId: "t", name: "電車", status: "draft", days: [{ spots: [], legs, lodging: null }] });

  it("Transitous で求めた線があるときだけ true（出典を地図に出す）", () => {
    expect(usesTransitous(plan([routeLeg("car", "routes_api"), routeLeg("train", "transitous")]))).toBe(true);
    expect(usesTransitous(plan([routeLeg("car", "routes_api"), routeLeg("train", "straight")]))).toBe(false);
    expect(usesTransitous(plan([]))).toBe(false);
  });
});

describe("fitPaddingFor", () => {
  const pad = { top: 96, right: 480, bottom: 96, left: 336 };
  it("広い画面では余白を変えない", async () => {
    const { fitPaddingFor } = await import("./plan-route");
    expect(fitPaddingFor(pad, 1920, 1080)).toEqual(pad);
  });
  it("iPad のように狭い画面では、余白の合計を幅の半分以下にする", async () => {
    const { fitPaddingFor } = await import("./plan-route");
    const r = fitPaddingFor(pad, 810, 1080);
    expect(r.left + r.right).toBeLessThanOrEqual(405);
    expect(r.left).toBeGreaterThan(0);
    expect(r.top).toBe(96);
  });
  it("大きさが 0 でも負の値にならない", async () => {
    const { fitPaddingFor } = await import("./plan-route");
    expect(fitPaddingFor(pad, 0, 0)).toEqual({ top: 0, right: 0, bottom: 0, left: 0 });
  });
});

describe("legLineShape", () => {
  it("電車でも、車の経路で描いた区間は実線、電車の経路なら点線", () => {
    expect(legLineShape({ mode: "train", pathSource: "routes_api" })).toBe("solid");
    expect(legLineShape({ mode: "train", pathSource: "transitous" })).toBe("dashed");
    expect(legLineShape({ mode: "train", pathSource: "straight" })).toBe("dashed");
    expect(legLineShape({ mode: "car" })).toBe("solid");
    expect(legLineShape({ mode: "plane", pathSource: "straight" })).toBe("arc");
  });
});
