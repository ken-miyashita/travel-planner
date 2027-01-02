import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PlanDay } from "./plan";
import { planDaysSchema } from "./plan-schema";
import {
  MAX_PATH_POINTS,
  TRANSITOUS_USER_AGENT,
  attachLegPaths,
  decodePolyline,
  findLegPath,
  nextMorningJst,
  simplifyPath,
  type FindLegPath,
} from "./route-path";

// Google の説明にある例（精度 5）: (38.5, -120.2) → (40.7, -120.95) → (43.252, -126.453)
const SAMPLE = "_p~iF~ps|U_ulLnnqC_mqNvxq`@";

const YOKOHAMA = { lat: 35.46, lng: 139.62 };
const KANAZAWA = { lat: 36.578, lng: 136.648 };

const fetchMock = vi.fn();

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  fetchMock.mockReset();
});

describe("decodePolyline", () => {
  it("精度 5 の Encoded Polyline を点に戻す", () => {
    expect(decodePolyline(SAMPLE, 5)).toEqual([
      { lat: 38.5, lng: -120.2 },
      { lat: 40.7, lng: -120.95 },
      { lat: 43.252, lng: -126.453 },
    ]);
  });

  it("精度 6 なら 10 分の 1 の値になる（Transitous）", () => {
    const points = decodePolyline(SAMPLE, 6);
    expect(points[0].lat).toBeCloseTo(3.85, 10);
    expect(points[2].lng).toBeCloseTo(-12.6453, 10);
  });

  it("空なら点はない。途中で切れた文字列でも止まる", () => {
    expect(decodePolyline("", 5)).toEqual([]);
    expect(() => decodePolyline("_p~iF~ps|U_", 5)).not.toThrow();
  });
});

describe("simplifyPath", () => {
  it("まっすぐ並んだ点は両端だけ残す", () => {
    const line = Array.from({ length: 50 }, (_, i) => ({ lat: 35 + i * 0.01, lng: 139 }));
    expect(simplifyPath(line)).toEqual([
      { lat: 35, lng: 139 },
      { lat: 35.49, lng: 139 },
    ]);
  });

  it("曲がり角は残す", () => {
    const path = [
      { lat: 35, lng: 139 },
      { lat: 35.05, lng: 139 },
      { lat: 35.1, lng: 139 },
      { lat: 35.1, lng: 139.05 },
      { lat: 35.1, lng: 139.1 },
    ];
    expect(simplifyPath(path)).toEqual([
      { lat: 35, lng: 139 },
      { lat: 35.1, lng: 139 },
      { lat: 35.1, lng: 139.1 },
    ]);
  });

  it("点が多すぎれば上限まで減らし、両端は必ず残す", () => {
    const zigzag = Array.from({ length: 5000 }, (_, i) => ({ lat: 35 + i * 0.001, lng: 139 + (i % 2) * 0.01 }));
    const out = simplifyPath(zigzag);
    expect(out.length).toBeLessThanOrEqual(MAX_PATH_POINTS);
    expect(out[0]).toEqual({ lat: 35, lng: 139 });
    expect(out.at(-1)).toEqual({ lat: 39.999, lng: 139.01 });
  });

  it("緯度経度を小数 5 桁に丸める", () => {
    expect(simplifyPath([{ lat: 35.1234567, lng: 139.7654321 }, { lat: 36, lng: 140 }])[0]).toEqual({ lat: 35.12346, lng: 139.76543 });
  });
});

describe("nextMorningJst", () => {
  it("日本時間の翌日の朝 10 時にする", () => {
    // 日本時間 2027-01-11 23:30
    expect(nextMorningJst(new Date("2027-01-11T14:30:00Z"))).toBe("2027-01-12T10:00:00+09:00");
    // 日本時間 2027-01-12 00:30（UTC ではまだ 11 日）
    expect(nextMorningJst(new Date("2027-01-11T15:30:00Z"))).toBe("2027-01-13T10:00:00+09:00");
  });
});

describe("findLegPath（車: Routes API）", () => {
  it("サーバー用のキーで Routes API に頼み、道路に沿った線を返す", async () => {
    vi.stubEnv("GOOGLE_MAPS_SERVER_API_KEY", "test-key");
    fetchMock.mockResolvedValue(json({ routes: [{ polyline: { encodedPolyline: SAMPLE } }] }));

    const result = await findLegPath("rental_car", YOKOHAMA, KANAZAWA);

    expect(result.pathSource).toBe("routes_api");
    // 地図の印とつながるよう、両端に出発と到着を足す
    expect(result.path[0]).toEqual(YOKOHAMA);
    expect(result.path.at(-1)).toEqual(KANAZAWA);
    expect(result.path).toContainEqual({ lat: 40.7, lng: -120.95 });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://routes.googleapis.com/directions/v2:computeRoutes");
    expect(init.method).toBe("POST");
    expect(init.headers["X-Goog-Api-Key"]).toBe("test-key");
    expect(init.headers["X-Goog-FieldMask"]).toBe("routes.polyline.encodedPolyline");
    expect(JSON.parse(init.body)).toMatchObject({
      origin: { location: { latLng: { latitude: 35.46, longitude: 139.62 } } },
      destination: { location: { latLng: { latitude: 36.578, longitude: 136.648 } } },
      travelMode: "DRIVE",
    });
  });

  it("キーがなければ問い合わせず、直線にする", async () => {
    vi.stubEnv("GOOGLE_MAPS_SERVER_API_KEY", "");

    expect(await findLegPath("car", YOKOHAMA, KANAZAWA)).toEqual({ path: [YOKOHAMA, KANAZAWA], pathSource: "straight" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("Routes API が失敗したら直線にする（API が有効でない・経路がない・つながらない）", async () => {
    vi.stubEnv("GOOGLE_MAPS_SERVER_API_KEY", "test-key");
    const straight = { path: [YOKOHAMA, KANAZAWA], pathSource: "straight" };

    fetchMock.mockResolvedValueOnce(json({ error: { status: "PERMISSION_DENIED" } }, 403));
    expect(await findLegPath("car", YOKOHAMA, KANAZAWA)).toEqual(straight);

    fetchMock.mockResolvedValueOnce(json({}));
    expect(await findLegPath("car", YOKOHAMA, KANAZAWA)).toEqual(straight);

    fetchMock.mockRejectedValueOnce(new Error("network"));
    expect(await findLegPath("car", YOKOHAMA, KANAZAWA)).toEqual(straight);
  });
});

describe("findLegPath（電車: Transitous）", () => {
  it("Transitous に、アプリの名前と連絡先を添えて頼み、線路に沿った線を返す", async () => {
    fetchMock.mockResolvedValue(
      json({
        itineraries: [
          {
            legs: [
              { mode: "WALK", legGeometry: { points: SAMPLE, precision: 5 } },
              { mode: "HIGHSPEED_RAIL", legGeometry: { points: SAMPLE, precision: 6 } },
            ],
          },
        ],
      }),
    );

    const result = await findLegPath("train", YOKOHAMA, KANAZAWA);

    expect(result.pathSource).toBe("transitous");
    expect(result.path[0]).toEqual(YOKOHAMA);
    expect(result.path.at(-1)).toEqual(KANAZAWA);
    // 歩く区間と電車の区間をつないだ線
    expect(result.path).toContainEqual({ lat: 40.7, lng: -120.95 });
    expect(result.path).toContainEqual({ lat: 4.07, lng: -12.095 });
    const [url, init] = fetchMock.mock.calls[0];
    const u = new URL(String(url));
    expect(u.origin + u.pathname).toBe("https://api.transitous.org/api/v5/plan");
    expect(u.searchParams.get("fromPlace")).toBe("35.46,139.62");
    expect(u.searchParams.get("toPlace")).toBe("36.578,136.648");
    expect(u.searchParams.get("time")).toMatch(/^\d{4}-\d{2}-\d{2}T10:00:00\+09:00$/);
    expect(init.headers["User-Agent"]).toBe(TRANSITOUS_USER_AGENT);
    expect(TRANSITOUS_USER_AGENT).toMatch(/^travel-planner\/\S+ \(\+https:\/\/github\.com\//);
  });

  it("歩くだけの案しかなければ、直線にする", async () => {
    fetchMock.mockResolvedValue(json({ itineraries: [{ legs: [{ mode: "WALK", legGeometry: { points: SAMPLE, precision: 5 } }] }] }));

    expect(await findLegPath("train", YOKOHAMA, KANAZAWA)).toEqual({ path: [YOKOHAMA, KANAZAWA], pathSource: "straight" });
  });

  it("経路がない・Transitous が失敗したら直線にする", async () => {
    const straight = { path: [YOKOHAMA, KANAZAWA], pathSource: "straight" };

    fetchMock.mockResolvedValueOnce(json({ itineraries: [] }));
    expect(await findLegPath("train", YOKOHAMA, KANAZAWA)).toEqual(straight);

    fetchMock.mockResolvedValueOnce(json({ error: "busy" }, 503));
    expect(await findLegPath("train", YOKOHAMA, KANAZAWA)).toEqual(straight);

    fetchMock.mockRejectedValueOnce(new Error("timeout"));
    expect(await findLegPath("train", YOKOHAMA, KANAZAWA)).toEqual(straight);
  });
});

describe("findLegPath（電車の経路がないときは車）", () => {
  it("Transitous で経路がなければ、Routes API の道路に沿った線にする", async () => {
    vi.stubEnv("GOOGLE_MAPS_SERVER_API_KEY", "test-key");
    fetchMock
      .mockResolvedValueOnce(json({ itineraries: [] }))
      .mockResolvedValueOnce(json({ routes: [{ polyline: { encodedPolyline: SAMPLE } }] }));

    const result = await findLegPath("train", YOKOHAMA, KANAZAWA);

    expect(result.pathSource).toBe("routes_api");
    expect(result.path).toContainEqual({ lat: 40.7, lng: -120.95 });
    expect(String(fetchMock.mock.calls[1][0])).toBe("https://routes.googleapis.com/directions/v2:computeRoutes");
  });

  it("Transitous が落ちていても車にする。車も求められなければ直線", async () => {
    vi.stubEnv("GOOGLE_MAPS_SERVER_API_KEY", "test-key");
    fetchMock.mockRejectedValueOnce(new Error("timeout")).mockResolvedValueOnce(json({ routes: [{ polyline: { encodedPolyline: SAMPLE } }] }));
    expect((await findLegPath("train", YOKOHAMA, KANAZAWA)).pathSource).toBe("routes_api");

    fetchMock.mockResolvedValueOnce(json({ itineraries: [] })).mockResolvedValueOnce(json({}));
    expect(await findLegPath("train", YOKOHAMA, KANAZAWA)).toEqual({ path: [YOKOHAMA, KANAZAWA], pathSource: "straight" });
  });
});

describe("findLegPath（飛行機・同じ地点）", () => {
  it("飛行機は問い合わせず 2 点のまま（弧は画面で描く）", async () => {
    expect(await findLegPath("plane", YOKOHAMA, KANAZAWA)).toEqual({ path: [YOKOHAMA, KANAZAWA], pathSource: "straight" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("出発と到着が同じ地点なら問い合わせない", async () => {
    vi.stubEnv("GOOGLE_MAPS_SERVER_API_KEY", "test-key");
    expect((await findLegPath("car", YOKOHAMA, YOKOHAMA)).pathSource).toBe("straight");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("attachLegPaths", () => {
  const leg = (from: string, to: string, mode: "car" | "train", a: { lat: number; lng: number }, b: { lat: number; lng: number }) => ({
    from,
    to,
    mode,
    minutes: 60,
    yen: 1000,
    source: "ai_estimate" as const,
    path: [a, b],
  });

  it("全部の区間に線と出どころを入れる。同じ区間は 1 回だけ問い合わせ、元のプランは変えない", async () => {
    const days: PlanDay[] = [
      { spots: [], legs: [leg("横浜駅", "金沢駅", "train", YOKOHAMA, KANAZAWA)], lodging: null },
      {
        spots: [],
        legs: [leg("金沢駅", "横浜駅", "car", KANAZAWA, YOKOHAMA), leg("横浜駅", "金沢駅", "train", YOKOHAMA, KANAZAWA)],
        lodging: null,
      },
    ];
    const find = vi.fn<FindLegPath>(async (mode, from, to) => ({
      path: [from, { lat: 36, lng: 138 }, to],
      pathSource: mode === "train" ? "transitous" : "routes_api",
    }));

    const routed = await attachLegPaths(days, find);

    expect(find).toHaveBeenCalledTimes(2);
    expect(routed[0].legs[0]).toMatchObject({ pathSource: "transitous", path: [YOKOHAMA, { lat: 36, lng: 138 }, KANAZAWA] });
    expect(routed[1].legs[0]).toMatchObject({ pathSource: "routes_api", path: [KANAZAWA, { lat: 36, lng: 138 }, YOKOHAMA] });
    expect(routed[1].legs[1].pathSource).toBe("transitous");
    // 時間と費用は AI の見積もりのまま
    expect(routed[0].legs[0]).toMatchObject({ minutes: 60, yen: 1000, source: "ai_estimate" });
    expect(days[0].legs[0].path).toEqual([YOKOHAMA, KANAZAWA]);
    expect(days[0].legs[0]).not.toHaveProperty("pathSource");
    // 保存できる形のまま
    expect(planDaysSchema.safeParse(routed).success).toBe(true);
  });

  it("区間がなければ問い合わせない", async () => {
    const find = vi.fn<FindLegPath>();
    expect(await attachLegPaths([{ spots: [], legs: [], lodging: null }], find)).toEqual([{ spots: [], legs: [], lodging: null }]);
    expect(find).not.toHaveBeenCalled();
  });
});
