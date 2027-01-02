// 地図に描く経路の線を、交通手段ごとに経路のサービスで求める（プラン作りの段階 4）。サーバー側だけで使う。
//
// - 車（自家用車・レンタカー）: Google の Routes API（サーバー用のキー GOOGLE_MAPS_SERVER_API_KEY）
// - 電車: Transitous（https://transitous.org/ 。公開されている無料の経路検索）。日本では取れない路線もある。
//   取れなかった区間は、車（Routes API）で道路に沿って描く
// - 飛行機: 2 点のまま。弧は画面で描く（plan-route.ts の legLine）
//
// 求められなかったとき（キーがない・経路がない・サービスが落ちている）は、出発と到着を結ぶ直線にして、
// プランの保存は止めない。どこから求めたかは pathSource に残す。
// 求めた線は点が多いので、見た目が変わらない程度に間引いてから保存する。
// 時間と費用は、まだ AI の見積もりのまま（docs/plan-develop-interactive-planning.md）。

import type { LatLng, PathSource, PlanDay, TransportMode } from "./plan";

// Transitous の利用条件で、アプリの名前・版・連絡先を送ることになっている
export const TRANSITOUS_USER_AGENT = "travel-planner/0.1.0 (+https://github.com/ken-miyashita/travel-planner)";

const TIMEOUT_MS = 10_000;
// 1 区間に残す点の数の上限。プランは画面にも送るので、多くしすぎない
export const MAX_PATH_POINTS = 500;
// 同時に問い合わせる区間の数
const CONCURRENCY = 4;

export type LegPath = { path: LatLng[]; pathSource: PathSource };

export type FindLegPath = (mode: TransportMode, from: LatLng, to: LatLng) => Promise<LegPath>;

const point = ({ lat, lng }: LatLng): LatLng => ({ lat, lng });

function straight(from: LatLng, to: LatLng): LegPath {
  return { path: [point(from), point(to)], pathSource: "straight" };
}

// 1 区間の線を求める。失敗しても投げず、直線を返す
export async function findLegPath(mode: TransportMode, from: LatLng, to: LatLng): Promise<LegPath> {
  if (from.lat === to.lat && from.lng === to.lng) return straight(from, to);
  try {
    let found: LatLng[] | null = null;
    let source: PathSource = "straight";
    if (mode === "car" || mode === "rental_car") {
      found = await driveRoute(from, to);
      source = "routes_api";
    } else if (mode === "train") {
      found = await trainRoute(from, to).catch((e) => {
        console.error("電車の経路を求められませんでした", e);
        return null;
      });
      source = "transitous";
      // 駅から離れた区間など、電車の経路がないときは、車で行くものとして道路に沿って描く
      if (!found || found.length < 2) {
        found = await driveRoute(from, to);
        source = "routes_api";
      }
    }
    if (!found || found.length < 2) return straight(from, to);
    // 道路や駅の上の点から始まるので、地図の印（出発と到着）とつながるよう両端を足す
    return { path: simplifyPath([point(from), ...found, point(to)]), pathSource: source };
  } catch (e) {
    console.error(`経路を求められませんでした（${mode}）`, e);
    return straight(from, to);
  }
}

// プランの全部の区間に線を入れる。同じ区間は 1 回だけ問い合わせる
export async function attachLegPaths(days: PlanDay[], find: FindLegPath = findLegPath): Promise<PlanDay[]> {
  const memo = new Map<string, Promise<LegPath>>();
  const jobs: (() => Promise<void>)[] = [];
  const result = days.map((day) => ({
    ...day,
    legs: day.legs.map((leg) => {
      const copy = { ...leg };
      const from = leg.path[0];
      const to = leg.path[leg.path.length - 1];
      const key = `${leg.mode}|${from.lat},${from.lng}|${to.lat},${to.lng}`;
      jobs.push(async () => {
        let p = memo.get(key);
        if (!p) {
          p = find(leg.mode, from, to);
          memo.set(key, p);
        }
        const found = await p;
        copy.path = found.path;
        copy.pathSource = found.pathSource;
      });
      return copy;
    }),
  }));
  // 少しずつ並べて問い合わせる
  let next = 0;
  const worker = async () => {
    while (next < jobs.length) await jobs[next++]();
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, jobs.length) }, worker));
  return result;
}

// ---- 車: Routes API ----

async function driveRoute(from: LatLng, to: LatLng): Promise<LatLng[] | null> {
  const key = process.env.GOOGLE_MAPS_SERVER_API_KEY;
  if (!key) return null;
  const at = ({ lat, lng }: LatLng) => ({ location: { latLng: { latitude: lat, longitude: lng } } });
  const res = await fetch("https://routes.googleapis.com/directions/v2:computeRoutes", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Api-Key": key,
      "X-Goog-FieldMask": "routes.polyline.encodedPolyline",
    },
    body: JSON.stringify({ origin: at(from), destination: at(to), travelMode: "DRIVE", languageCode: "ja", regionCode: "JP" }),
    cache: "no-store",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) {
    console.error(`車の経路を求められませんでした: ${res.status}`);
    return null;
  }
  const body = (await res.json().catch(() => null)) as { routes?: { polyline?: { encodedPolyline?: string } }[] } | null;
  const encoded = body?.routes?.[0]?.polyline?.encodedPolyline;
  return encoded ? decodePolyline(encoded, 5) : null;
}

// ---- 電車: Transitous ----

type TransitousLeg = { mode?: string; legGeometry?: { points?: string; precision?: number } };

async function trainRoute(from: LatLng, to: LatLng, now = new Date()): Promise<LatLng[] | null> {
  const url = new URL("https://api.transitous.org/api/v5/plan");
  url.searchParams.set("fromPlace", `${from.lat},${from.lng}`);
  url.searchParams.set("toPlace", `${to.lat},${to.lng}`);
  // 時刻で経路が変わるので、どのプランも同じ条件にそろえる（翌日の朝 10 時）
  url.searchParams.set("time", nextMorningJst(now));
  const res = await fetch(url, {
    headers: { "User-Agent": TRANSITOUS_USER_AGENT },
    cache: "no-store",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) {
    console.error(`電車の経路を求められませんでした: ${res.status}`);
    return null;
  }
  const body = (await res.json().catch(() => null)) as { itineraries?: { legs?: TransitousLeg[] }[] } | null;
  // 歩くだけの案は電車の経路ではないので使わない
  const itinerary = body?.itineraries?.find((it) => it.legs?.some((l) => l.mode && l.mode !== "WALK"));
  if (!itinerary?.legs) return null;
  const points: LatLng[] = [];
  for (const leg of itinerary.legs) {
    const encoded = leg.legGeometry?.points;
    if (encoded) points.push(...decodePolyline(encoded, leg.legGeometry?.precision ?? 6));
  }
  return points;
}

// 翌日の朝 10 時（日本時間）を ISO 8601 で
export function nextMorningJst(now: Date): string {
  const jst = new Date(now.getTime() + 9 * 60 * 60 * 1000);
  jst.setUTCDate(jst.getUTCDate() + 1);
  return `${jst.toISOString().slice(0, 10)}T10:00:00+09:00`;
}

// ---- 線の点の扱い ----

// Google の Encoded Polyline（Routes API は精度 5、Transitous は精度 6 など）を点に戻す
export function decodePolyline(encoded: string, precision: number): LatLng[] {
  const factor = 10 ** precision;
  const points: LatLng[] = [];
  let index = 0;
  let lat = 0;
  let lng = 0;
  const next = () => {
    let result = 0;
    let shift = 0;
    let b: number;
    do {
      b = encoded.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20); // 文字列の終わりを越えると NaN になって止まる
    return result & 1 ? ~(result >> 1) : result >> 1;
  };
  while (index < encoded.length) {
    lat += next();
    if (index >= encoded.length) break;
    lng += next();
    points.push({ lat: lat / factor, lng: lng / factor });
  }
  return points;
}

// 見た目が変わらない程度に点を間引く（Douglas-Peucker）。それでも多ければ、許す誤差を広げて間引き直す。
// 両端の点は必ず残す。緯度経度は小数 5 桁（1m くらい）に丸める
export function simplifyPath(path: LatLng[], maxPoints = MAX_PATH_POINTS): LatLng[] {
  const rounded = path.map(({ lat, lng }) => ({ lat: Math.round(lat * 1e5) / 1e5, lng: Math.round(lng * 1e5) / 1e5 }));
  let tolerance = 0.0001; // 緯度経度の度（10m くらい）
  let out = douglasPeucker(rounded, tolerance);
  while (out.length > maxPoints) {
    tolerance *= 2;
    out = douglasPeucker(rounded, tolerance);
  }
  return out;
}

function douglasPeucker(path: LatLng[], tolerance: number): LatLng[] {
  if (path.length <= 2) return path.slice();
  const keep = new Uint8Array(path.length);
  keep[0] = 1;
  keep[path.length - 1] = 1;
  const stack: [number, number][] = [[0, path.length - 1]];
  while (stack.length > 0) {
    const [first, last] = stack.pop()!;
    let farthest = -1;
    let maxDist = tolerance;
    for (let i = first + 1; i < last; i++) {
      const d = distanceToSegment(path[i], path[first], path[last]);
      if (d > maxDist) {
        maxDist = d;
        farthest = i;
      }
    }
    if (farthest >= 0) {
      keep[farthest] = 1;
      stack.push([first, farthest], [farthest, last]);
    }
  }
  return path.filter((_, i) => keep[i]);
}

// 点から線分までの距離（緯度経度の度のまま。間引きの目安なので十分）
function distanceToSegment(p: LatLng, a: LatLng, b: LatLng): number {
  const dx = b.lng - a.lng;
  const dy = b.lat - a.lat;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.lng - a.lng) * dx + (p.lat - a.lat) * dy) / len2));
  const x = a.lng + t * dx - p.lng;
  const y = a.lat + t * dy - p.lat;
  return Math.sqrt(x * x + y * y);
}
