import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { distanceMeters, getLodging, searchLodging } from "./lodging-search";

const KANAZAWA = { name: "金沢駅", lat: 36.578, lng: 136.648 };

const fetchMock = vi.fn();

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

// Places API の答えの 1 件
function place(id: string, name: string, lat = 36.58, lng = 136.65, extra: Record<string, unknown> = {}) {
  return {
    id,
    displayName: { text: name },
    rating: 4.2,
    userRatingCount: 321,
    location: { latitude: lat, longitude: lng },
    googleMapsUri: `https://maps.google.com/?cid=${id}`,
    ...extra,
  };
}

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("GOOGLE_MAPS_SERVER_API_KEY", "test-key");
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  fetchMock.mockReset();
});

describe("distanceMeters", () => {
  it("2 点の距離を m で返す（緯度 0.01 度は約 1.1km）", () => {
    expect(distanceMeters({ lat: 36, lng: 136 }, { lat: 36.01, lng: 136 })).toBeGreaterThan(1100);
    expect(distanceMeters({ lat: 36, lng: 136 }, { lat: 36.01, lng: 136 })).toBeLessThan(1120);
    expect(distanceMeters(KANAZAWA, KANAZAWA)).toBe(0);
  });
});

describe("searchLodging", () => {
  it("泊まる地域のまわりの宿を、Places API のテキスト検索で探す", async () => {
    fetchMock.mockResolvedValue(json({ places: [place("A1", "金沢ホテル"), place("B2", "旅館かなざわ")] }));

    const result = await searchLodging(KANAZAWA);

    expect(result).toEqual({
      ok: true,
      options: [
        { placeId: "A1", name: "金沢ホテル", rating: 4.2, ratingCount: 321, lat: 36.58, lng: 136.65, url: "https://maps.google.com/?cid=A1" },
        { placeId: "B2", name: "旅館かなざわ", rating: 4.2, ratingCount: 321, lat: 36.58, lng: 136.65, url: "https://maps.google.com/?cid=B2" },
      ],
    });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://places.googleapis.com/v1/places:searchText");
    expect(init.method).toBe("POST");
    expect(init.headers["X-Goog-Api-Key"]).toBe("test-key");
    expect(init.headers["X-Goog-FieldMask"]).toBe(
      "places.id,places.displayName,places.rating,places.userRatingCount,places.location,places.googleMapsUri",
    );
    expect(JSON.parse(init.body)).toMatchObject({
      textQuery: "ホテル 旅館 金沢駅",
      includedType: "lodging",
      strictTypeFiltering: true,
      locationBias: { circle: { center: { latitude: 36.578, longitude: 136.648 } } },
      languageCode: "ja",
    });
  });

  it("希望があれば、検索の言葉にする", async () => {
    fetchMock.mockResolvedValue(json({ places: [place("A1", "金沢の温泉旅館")] }));

    await searchLodging(KANAZAWA, "温泉旅館");

    expect(JSON.parse(fetchMock.mock.calls[0][1].body).textQuery).toBe("温泉旅館 金沢駅");
  });

  it("候補は 3 つまで。遠すぎる宿・足りない値がある宿・https でないリンクの宿は出さない", async () => {
    fetchMock.mockResolvedValue(
      json({
        places: [
          place("FAR", "富山のホテル", 36.7, 137.21), // 50km くらい先
          place("NOURL", "リンクなし", 36.58, 136.65, { googleMapsUri: undefined }),
          place("HTTP", "http のリンク", 36.58, 136.65, { googleMapsUri: "http://maps.google.com/?cid=1" }),
          place("bad/id", "変な ID"),
          { id: "NOLOC", displayName: { text: "位置なし" }, googleMapsUri: "https://maps.google.com/?cid=2" },
          place("A1", "宿 1"),
          place("A2", "宿 2", 36.58, 136.65, { rating: undefined, userRatingCount: undefined }),
          place("A3", "宿 3"),
          place("A4", "宿 4"),
        ],
      }),
    );

    const result = await searchLodging(KANAZAWA);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.options.map((o) => o.placeId)).toEqual(["A1", "A2", "A3"]);
    expect(result.options[1]).toMatchObject({ rating: null, ratingCount: null });
  });

  it("見つからなければ、その地域の名前を入れて伝える", async () => {
    fetchMock.mockResolvedValue(json({}));
    expect(await searchLodging(KANAZAWA)).toEqual({ ok: false, error: expect.stringContaining("金沢駅") });
  });

  it("Places API が失敗したら、もう一度試すよう伝える", async () => {
    fetchMock.mockResolvedValueOnce(json({ error: {} }, 403));
    expect((await searchLodging(KANAZAWA)).ok).toBe(false);
    fetchMock.mockRejectedValueOnce(new Error("network"));
    expect((await searchLodging(KANAZAWA)).ok).toBe(false);
  });

  it("キーがなければ問い合わせない", async () => {
    vi.stubEnv("GOOGLE_MAPS_SERVER_API_KEY", "");
    expect((await searchLodging(KANAZAWA)).ok).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("getLodging", () => {
  it("宿を ID から読み直す", async () => {
    fetchMock.mockResolvedValue(json(place("A1", "金沢ホテル")));

    expect(await getLodging("A1")).toEqual({
      placeId: "A1",
      name: "金沢ホテル",
      rating: 4.2,
      ratingCount: 321,
      lat: 36.58,
      lng: 136.65,
      url: "https://maps.google.com/?cid=A1",
    });
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toMatch(/^https:\/\/places\.googleapis\.com\/v1\/places\/A1\?/);
    expect(init.headers["X-Goog-Api-Key"]).toBe("test-key");
    expect(init.headers["X-Goog-FieldMask"]).toBe("id,displayName,rating,userRatingCount,location,googleMapsUri");
  });

  it("ID の形が正しくなければ問い合わせない（URL に入れるため）", async () => {
    expect(await getLodging("../places:searchText")).toBeNull();
    expect(await getLodging("")).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("読めなければ null", async () => {
    fetchMock.mockResolvedValueOnce(json({ error: {} }, 404));
    expect(await getLodging("A1")).toBeNull();
    fetchMock.mockResolvedValueOnce(json({ id: "A1" }));
    expect(await getLodging("A1")).toBeNull();
    fetchMock.mockRejectedValueOnce(new Error("network"));
    expect(await getLodging("A1")).toBeNull();
  });
});
