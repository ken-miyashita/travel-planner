// 地図に描く経路の見た目（docs/plan-develop-interactive-planning.md の「地図では、日ごとに色を変え、プランは 1 つずつ出す」）。
// 色は日ごと、線の形は交通手段。車は実線、電車は点線、飛行機は弧。

import type { LatLng, Leg, Plan, TransportMode } from "./plan";

// 日ごとの色。隣り合う日が、色の違いが見分けにくい人にも分かれるよう、明るさも変えている
export const DAY_COLORS = ["#2563eb", "#ea580c", "#7c3aed", "#0d9488", "#be185d", "#4d7c0f"];

export function dayColor(dayIndex: number): string {
  return DAY_COLORS[dayIndex % DAY_COLORS.length];
}

export type LineShape = "solid" | "dashed" | "arc";

// 1 区間の線の形。電車の区間でも、車の経路（Routes API）で描いた線は実線にする
export function legLineShape(leg: Pick<Leg, "mode" | "pathSource">): LineShape {
  if (leg.mode === "train" && leg.pathSource === "routes_api") return "solid";
  return legShape(leg.mode);
}

export function legShape(mode: TransportMode): LineShape {
  switch (mode) {
    case "car":
    case "rental_car":
      return "solid";
    case "train":
      return "dashed";
    case "plane":
      return "arc";
  }
}

// 2 点を結ぶ弧の点を返す。進む向きの左側にふくらませる。
// 地図の縮尺の違いは気にせず、緯度経度の上でそのまま曲げる（見た目の目印なので十分）
export function arcPoints(from: LatLng, to: LatLng, segments = 32, bulge = 0.2): LatLng[] {
  const dLat = to.lat - from.lat;
  const dLng = to.lng - from.lng;
  // 中点から、2 点を結ぶ線に直角な向きへずらした点を制御点にする
  const control = {
    lat: (from.lat + to.lat) / 2 + dLng * bulge,
    lng: (from.lng + to.lng) / 2 - dLat * bulge,
  };
  const points: LatLng[] = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const a = (1 - t) * (1 - t);
    const b = 2 * (1 - t) * t;
    const c = t * t;
    points.push({
      lat: a * from.lat + b * control.lat + c * to.lat,
      lng: a * from.lng + b * control.lng + c * to.lng,
    });
  }
  return points;
}

// 1 区間の線の点。飛行機は、出発と到着を結ぶ弧にする
export function legLine(mode: TransportMode, path: LatLng[]): LatLng[] {
  if (legShape(mode) === "arc" && path.length >= 2) return arcPoints(path[0], path[path.length - 1]);
  return path;
}

// 車や電車なのに、経路が見つからず直線で描いている区間か（段階 4 より前に保存したプランも直線）
export function isStraightFallback(leg: Leg): boolean {
  if (leg.mode === "plane") return false;
  return leg.pathSource !== "routes_api" && leg.pathSource !== "transitous";
}

// Transitous で求めた線があるか。あれば、Transitous の利用条件どおり出典を地図に出す
export function usesTransitous(plan: Plan): boolean {
  return plan.days.some((d) => d.legs.some((l) => l.pathSource === "transitous"));
}

export type FitPadding = { top: number; right: number; bottom: number; left: number };

// fitBounds の余白を、地図の大きさに収まるように縮める。
// 余白が地図より大きいと、拡大率が負になって世界地図（地球 1 周以上）になる（iPad など幅の狭い画面）。
// 余白の合計は、幅・高さそれぞれの半分までにして、経路の見える範囲を半分以上残す。
export function fitPaddingFor(padding: FitPadding, width: number, height: number): FitPadding {
  const shrink = (a: number, b: number, size: number): [number, number] => {
    const limit = Math.max(0, size) * 0.5;
    const total = a + b;
    if (total <= limit) return [a, b];
    const k = limit / total;
    return [Math.floor(a * k), Math.floor(b * k)];
  };
  const [left, right] = shrink(padding.left, padding.right, width);
  const [top, bottom] = shrink(padding.top, padding.bottom, height);
  return { top, right, bottom, left };
}
