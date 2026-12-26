// 宿の候補を探す・選んだ宿を読み直す（Google の Places API (New)。プラン作りの段階 5）。サーバー側だけで使う。
//
// - 候補は、泊まる地域（「金沢駅」など）のまわりのホテルや旅館を 3 つくらい
// - 宿の名前とリンクは、AI に書かせず、ここで Places API から読んだ値を使う（覚え違いで違う宿が入らないように）
// - 評価（rating・userRatingCount）を読むと、料金の区分が一段上がる（月 1,000 回までは無料）

import type { LatLng, LodgingOption } from "./plan";

const TIMEOUT_MS = 10_000;
export const LODGING_CANDIDATES = 3;
// 泊まる地域のまわりを優先して探す範囲（m）。これより遠い宿は、地域から外れているので出さない
const SEARCH_RADIUS_M = 5_000;
const MAX_DISTANCE_M = 15_000;

type PlaceBody = {
  id?: string;
  displayName?: { text?: string };
  rating?: number;
  userRatingCount?: number;
  location?: { latitude?: number; longitude?: number };
  googleMapsUri?: string;
};

export type LodgingSearch = { ok: true; options: LodgingOption[] } | { ok: false; error: string };

// Places API の場所の ID の形。URL の一部に入れるので、ほかの文字は通さない
export const PLACE_ID_PATTERN = /^[A-Za-z0-9_-]{1,300}$/;

function key(): string | null {
  return process.env.GOOGLE_MAPS_SERVER_API_KEY || null;
}

// 2 点の距離（m）。近いかどうかの目安なので、球として計算する
export function distanceMeters(a: LatLng, b: LatLng): number {
  const r = 6_371_000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * r * Math.asin(Math.sqrt(h));
}

function isHttps(url: string | undefined): url is string {
  if (!url) return false;
  try {
    return new URL(url).protocol === "https:";
  } catch {
    return false;
  }
}

// Places API の答えを、宿の候補の形にする。足りない値があれば null
function toOption(p: PlaceBody): LodgingOption | null {
  const name = p.displayName?.text?.trim();
  const lat = p.location?.latitude;
  const lng = p.location?.longitude;
  if (!p.id || !PLACE_ID_PATTERN.test(p.id) || !name || lat == null || lng == null || !isHttps(p.googleMapsUri)) return null;
  return {
    placeId: p.id,
    name: name.slice(0, 100),
    rating: typeof p.rating === "number" ? p.rating : null,
    ratingCount: typeof p.userRatingCount === "number" ? p.userRatingCount : null,
    lat,
    lng,
    url: p.googleMapsUri,
  };
}

// 泊まる地域のまわりの宿を探す。wish は「温泉旅館」「駅の近く」のような希望
export async function searchLodging(area: LatLng & { name: string }, wish?: string): Promise<LodgingSearch> {
  const k = key();
  if (!k) return { ok: false, error: "宿を探す設定（サーバー用の Google のキー）がありません" };
  const textQuery = `${wish?.trim() || "ホテル 旅館"} ${area.name}`;
  try {
    const res = await fetch("https://places.googleapis.com/v1/places:searchText", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": k,
        "X-Goog-FieldMask": "places.id,places.displayName,places.rating,places.userRatingCount,places.location,places.googleMapsUri",
      },
      body: JSON.stringify({
        textQuery,
        includedType: "lodging",
        strictTypeFiltering: true,
        locationBias: { circle: { center: { latitude: area.lat, longitude: area.lng }, radius: SEARCH_RADIUS_M } },
        languageCode: "ja",
        regionCode: "JP",
        pageSize: 10,
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) {
      console.error(`宿を探せませんでした: ${res.status}`);
      return { ok: false, error: "宿を探せませんでした。少し待ってからもう一度試してください" };
    }
    const body = (await res.json().catch(() => null)) as { places?: PlaceBody[] } | null;
    const options = (body?.places ?? [])
      .map(toOption)
      .filter((o): o is LodgingOption => o !== null && distanceMeters(area, o) <= MAX_DISTANCE_M)
      .slice(0, LODGING_CANDIDATES);
    if (options.length === 0) return { ok: false, error: `${area.name}のまわりに、条件に合う宿が見つかりませんでした` };
    return { ok: true, options };
  } catch (e) {
    console.error("宿を探せませんでした", e);
    return { ok: false, error: "宿を探せませんでした。少し待ってからもう一度試してください" };
  }
}

// 選んだ宿を ID から読み直す
export async function getLodging(placeId: string): Promise<LodgingOption | null> {
  const k = key();
  if (!k || !PLACE_ID_PATTERN.test(placeId)) return null;
  try {
    const res = await fetch(`https://places.googleapis.com/v1/places/${placeId}?languageCode=ja&regionCode=JP`, {
      headers: {
        "X-Goog-Api-Key": k,
        "X-Goog-FieldMask": "id,displayName,rating,userRatingCount,location,googleMapsUri",
      },
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) {
      console.error(`宿を読めませんでした: ${res.status}`);
      return null;
    }
    const body = (await res.json().catch(() => null)) as PlaceBody | null;
    return body ? toOption(body) : null;
  } catch (e) {
    console.error("宿を読めませんでした", e);
    return null;
  }
}
