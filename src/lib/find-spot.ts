// 自宅や旅行の出発地点を、名前から厳しめに探す（サーバー側だけで使う）。
//
// 保存したページの地名に使う geocode()（geocode.ts）は、少しでも近い場所が見つかれば受け入れる。
// 自宅や出発地点でそれをすると、「あいうえおかきくけこ」のような言葉でも、どこかの場所が入ってしまう。
// ここでは次のものを「見つからない」とみなす。
// - Geocoding API の結果が一部だけ合ったもの（partial_match）や、国全体（「日本」）
// - Places API (New) のテキスト検索で見つけた場所の名前が、入れた名前と重ならないもの
// 見つかったら、Google が返した場所の名前（label）も返し、画面で人が確かめられるようにする。

export type FoundSpot = { lat: number; lng: number; label: string };

type GeocodeBody = {
  status: string;
  results?: {
    geometry: { location: { lat: number; lng: number } };
    formatted_address?: string;
    partial_match?: boolean;
    types?: string[];
  }[];
};

type PlacesBody = {
  places?: { location?: { latitude: number; longitude: number }; displayName?: { text?: string }; formattedAddress?: string }[];
};

// 空白と表記のゆれ（全角・半角）をならして比べる
function normalize(s: string): string {
  return s.normalize("NFKC").replace(/\s+/g, "").toLowerCase();
}

// 見つけた場所の名前と、入れた名前のどちらかが、もう一方を含んでいれば同じ場所とみなす
export function namesOverlap(input: string, found: string): boolean {
  const a = normalize(input);
  const b = normalize(found);
  if (!a || !b) return false;
  return a.includes(b) || b.includes(a);
}

export async function findSpot(name: string): Promise<FoundSpot | null> {
  const key = process.env.GOOGLE_MAPS_SERVER_API_KEY;
  if (!key) return null;

  const url = new URL("https://maps.googleapis.com/maps/api/geocode/json");
  url.searchParams.set("address", name);
  url.searchParams.set("language", "ja");
  url.searchParams.set("region", "jp");
  url.searchParams.set("key", key);

  try {
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) return null;
    const body = (await res.json()) as GeocodeBody;
    if (body.status === "ZERO_RESULTS") return await searchSpot(name, key);
    const first = body.results?.[0];
    if (body.status !== "OK" || !first) {
      console.error(`場所の検索に失敗: ${body.status}`);
      return null;
    }
    // 一部だけ合った結果や、国全体の結果は、名前で探し直す（そこでも重ならなければ見つからない扱い）
    if (first.partial_match || first.types?.includes("country")) return await searchSpot(name, key);
    return { ...first.geometry.location, label: first.formatted_address ?? name };
  } catch (e) {
    console.error("場所の検索に失敗", e);
    return null;
  }
}

async function searchSpot(name: string, key: string): Promise<FoundSpot | null> {
  try {
    const res = await fetch("https://places.googleapis.com/v1/places:searchText", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": key,
        "X-Goog-FieldMask": "places.location,places.displayName,places.formattedAddress",
      },
      body: JSON.stringify({ textQuery: name, languageCode: "ja", regionCode: "JP", pageSize: 1 }),
      cache: "no-store",
    });
    if (!res.ok) {
      console.error(`場所の検索に失敗: ${res.status}`);
      return null;
    }
    const body = (await res.json().catch(() => null)) as PlacesBody | null;
    const place = body?.places?.[0];
    const found = place?.displayName?.text;
    if (!place?.location || !found || !namesOverlap(name, found)) return null;
    const label = place.formattedAddress ? `${found}（${place.formattedAddress}）` : found;
    return { lat: place.location.latitude, lng: place.location.longitude, label };
  } catch (e) {
    console.error("場所の検索に失敗", e);
    return null;
  }
}
