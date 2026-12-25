import { beforeEach, describe, expect, it, vi } from "vitest";
import { findSpot, namesOverlap } from "./find-spot";

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockReset();
  vi.stubEnv("GOOGLE_MAPS_SERVER_API_KEY", "test-key");
  vi.spyOn(console, "error").mockImplementation(() => {});
});

const geocodeOk = (extra: Record<string, unknown> = {}) =>
  Response.json({
    status: "OK",
    results: [{ geometry: { location: { lat: 35.46, lng: 139.62 } }, formatted_address: "日本、神奈川県横浜市西区 横浜駅", types: ["train_station"], ...extra }],
  });

const places = (displayName: string | null) =>
  Response.json({
    places: displayName === null ? [] : [{ location: { latitude: 34.7, longitude: 135.5 }, displayName: { text: displayName }, formattedAddress: "日本、大阪府大阪市" }],
  });

describe("namesOverlap", () => {
  it("どちらかがもう一方を含めば重なる。空白や全角半角の違いは気にしない", () => {
    expect(namesOverlap("横浜駅", "横浜駅")).toBe(true);
    expect(namesOverlap("世田谷区", "世田谷区役所")).toBe(true);
    expect(namesOverlap("ＪＲ 大阪駅", "JR大阪駅")).toBe(true);
    expect(namesOverlap("あいうえおかきくけこ", "あいおいニッセイ")).toBe(false);
  });
});

describe("findSpot", () => {
  it("キーが未設定なら、API を呼ばずに null を返す", async () => {
    vi.stubEnv("GOOGLE_MAPS_SERVER_API_KEY", "");
    expect(await findSpot("横浜駅")).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("住所検索でぴったり見つかれば、その場所と Google の名前を返す", async () => {
    fetchMock.mockResolvedValue(geocodeOk());
    expect(await findSpot("横浜駅")).toEqual({ lat: 35.46, lng: 139.62, label: "日本、神奈川県横浜市西区 横浜駅" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("一部だけ合った結果は受け入れず、名前で探し直す。名前が重ならなければ見つからない扱い", async () => {
    fetchMock.mockResolvedValueOnce(geocodeOk({ partial_match: true })).mockResolvedValueOnce(places("あいおいニッセイ同和損保"));
    expect(await findSpot("あいうえおかきくけこ")).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("国全体（日本）の結果は受け入れない", async () => {
    fetchMock.mockResolvedValueOnce(geocodeOk({ types: ["country", "political"] })).mockResolvedValueOnce(places(null));
    expect(await findSpot("あいうえおかきくけこ")).toBeNull();
  });

  it("住所検索で見つからず、名前で探して名前が重なれば受け入れる", async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ status: "ZERO_RESULTS", results: [] })).mockResolvedValueOnce(places("大阪駅"));
    expect(await findSpot("大阪駅")).toEqual({ lat: 34.7, lng: 135.5, label: "大阪駅（日本、大阪府大阪市）" });
  });

  it("名前で探しても何もなければ null", async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ status: "ZERO_RESULTS", results: [] })).mockResolvedValueOnce(places(null));
    expect(await findSpot("あいうえおかきくけこ")).toBeNull();
  });

  it("通信に失敗したら null", async () => {
    fetchMock.mockRejectedValue(new Error("network"));
    expect(await findSpot("横浜駅")).toBeNull();
  });
});
