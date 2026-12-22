// 地名から緯度経度を求める（Google Geocoding API）。サーバー側だけで使う。
// キーが未設定、または見つからなければ null を返し、保存自体は止めない。
// Geocoding API は住所向けで、山の名前などは見つからないことがある。その場合は
// Places API (New) のテキスト検索で探し直す（キーにこの API の許可が必要）。
export async function geocode(placeName: string): Promise<{ lat: number; lng: number } | null> {
  const key = process.env.GOOGLE_MAPS_SERVER_API_KEY;
  if (!key) return null;

  const url = new URL("https://maps.googleapis.com/maps/api/geocode/json");
  url.searchParams.set("address", placeName);
  url.searchParams.set("language", "ja");
  url.searchParams.set("key", key);

  try {
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) return null;
    const body = (await res.json()) as {
      status: string;
      results?: { geometry: { location: { lat: number; lng: number } } }[];
    };
    if (body.status === "ZERO_RESULTS") return await searchPlace(placeName, key);
    if (body.status !== "OK" || !body.results?.length) {
      console.error(`ジオコーディングに失敗: ${body.status}`);
      return null;
    }
    return body.results[0].geometry.location;
  } catch (e) {
    console.error("ジオコーディングに失敗", e);
    return null;
  }
}

async function searchPlace(placeName: string, key: string): Promise<{ lat: number; lng: number } | null> {
  try {
    const res = await fetch("https://places.googleapis.com/v1/places:searchText", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": key,
        "X-Goog-FieldMask": "places.location",
      },
      body: JSON.stringify({ textQuery: placeName, languageCode: "ja", regionCode: "JP", pageSize: 1 }),
      cache: "no-store",
    });
    if (!res.ok) {
      console.error(`場所の検索に失敗: ${res.status}`);
      return null;
    }
    const body = (await res.json().catch(() => null)) as {
      places?: { location?: { latitude: number; longitude: number } }[];
    } | null;
    const loc = body?.places?.[0]?.location;
    return loc ? { lat: loc.latitude, lng: loc.longitude } : null;
  } catch (e) {
    console.error("場所の検索に失敗", e);
    return null;
  }
}
