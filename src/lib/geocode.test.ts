import { beforeEach, describe, expect, it, vi } from "vitest";
import { geocode } from "./geocode";

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockReset();
  vi.stubEnv("GOOGLE_MAPS_SERVER_API_KEY", "test-key");
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("geocode", () => {
  it("キーが未設定なら、API を呼ばずに null を返す", async () => {
    vi.stubEnv("GOOGLE_MAPS_SERVER_API_KEY", "");

    expect(await geocode("京都")).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("見つかれば、最初の結果の緯度経度を返す", async () => {
    fetchMock.mockResolvedValue(
      Response.json({
        status: "OK",
        results: [{ geometry: { location: { lat: 35.01, lng: 135.76 } } }, { geometry: { location: { lat: 0, lng: 0 } } }],
      }),
    );

    expect(await geocode("京都")).toEqual({ lat: 35.01, lng: 135.76 });
    const url = new URL(String(fetchMock.mock.calls[0][0]));
    expect(url.origin + url.pathname).toBe("https://maps.googleapis.com/maps/api/geocode/json");
    expect(url.searchParams.get("address")).toBe("京都");
    expect(url.searchParams.get("language")).toBe("ja");
    expect(url.searchParams.get("key")).toBe("test-key");
  });

  it("見つからなければ null を返す", async () => {
    fetchMock.mockResolvedValue(Response.json({ status: "ZERO_RESULTS", results: [] }));

    expect(await geocode("存在しない場所")).toBeNull();
    expect(console.error).not.toHaveBeenCalled();
  });

  it("上限超えなどのエラーなら、記録して null を返す", async () => {
    fetchMock.mockResolvedValue(Response.json({ status: "OVER_QUERY_LIMIT" }));

    expect(await geocode("京都")).toBeNull();
    expect(console.error).toHaveBeenCalled();
  });

  it("HTTP のエラーなら null を返す", async () => {
    fetchMock.mockResolvedValue(new Response("error", { status: 500 }));

    expect(await geocode("京都")).toBeNull();
  });

  it("通信に失敗しても、例外を出さずに null を返す", async () => {
    fetchMock.mockRejectedValue(new TypeError("fetch failed"));

    expect(await geocode("京都")).toBeNull();
  });

  it("住所として見つからなければ、場所の検索で探し直す", async () => {
    fetchMock
      .mockResolvedValueOnce(Response.json({ status: "ZERO_RESULTS", results: [] }))
      .mockResolvedValueOnce(Response.json({ places: [{ location: { latitude: 36.1, longitude: 138.2 } }] }));

    expect(await geocode("霧ヶ峰")).toEqual({ lat: 36.1, lng: 138.2 });
    expect(String(fetchMock.mock.calls[1][0])).toBe("https://places.googleapis.com/v1/places:searchText");
    const init = fetchMock.mock.calls[1][1]!;
    expect(JSON.parse(String(init.body)).textQuery).toBe("霧ヶ峰");
    expect((init.headers as Record<string, string>)["X-Goog-Api-Key"]).toBe("test-key");
  });

  it("場所の検索でも見つからなければ null を返す", async () => {
    fetchMock
      .mockResolvedValueOnce(Response.json({ status: "ZERO_RESULTS", results: [] }))
      .mockResolvedValueOnce(Response.json({}));

    expect(await geocode("存在しない場所")).toBeNull();
  });

  it("場所の検索が使えなくても（許可がないなど）、null を返す", async () => {
    fetchMock
      .mockResolvedValueOnce(Response.json({ status: "ZERO_RESULTS", results: [] }))
      .mockResolvedValueOnce(new Response("denied", { status: 403 }));

    expect(await geocode("霧ヶ峰")).toBeNull();
    expect(console.error).toHaveBeenCalled();
  });
});
