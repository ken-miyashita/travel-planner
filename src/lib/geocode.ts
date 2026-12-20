// 地名から緯度経度を求める（Google Geocoding API）。サーバー側だけで使う。
// キーが未設定、または見つからなければ null を返し、保存自体は止めない。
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
    if (body.status !== "OK" || !body.results?.length) {
      if (body.status !== "ZERO_RESULTS") console.error(`ジオコーディングに失敗: ${body.status}`);
      return null;
    }
    return body.results[0].geometry.location;
  } catch (e) {
    console.error("ジオコーディングに失敗", e);
    return null;
  }
}
