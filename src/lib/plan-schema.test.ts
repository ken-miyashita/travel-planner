import { describe, expect, it } from "vitest";
import { MAX_DAYS, parsePlanDays } from "./plan-schema";
import { SAMPLE_PLANS } from "./plan-sample";

const a = { lat: 35, lng: 139 };
const b = { lat: 36, lng: 137 };

function day(overrides: Record<string, unknown> = {}) {
  return {
    spots: [{ name: "兼六園", ...b }],
    legs: [{ from: "自宅", to: "金沢", mode: "train", minutes: 160, yen: 14000, source: "ai_estimate", path: [a, b] }],
    lodging: { name: "金沢", ...b },
    ...overrides,
  };
}

describe("parsePlanDays", () => {
  it("見本のプランの日ごとの予定は、どれも通る", () => {
    for (const plan of SAMPLE_PLANS) expect(parsePlanDays(plan.days)).toEqual(plan.days);
  });

  it("空の配列は通る（まだ予定を決めていないプラン）", () => {
    expect(parsePlanDays([])).toEqual([]);
  });

  it("配列でなければ null", () => {
    expect(parsePlanDays({})).toBeNull();
    expect(parsePlanDays(null)).toBeNull();
  });

  it("知らない交通手段は通さない", () => {
    const bad = day({ legs: [{ ...day().legs[0], mode: "bicycle" }] });
    expect(parsePlanDays([bad])).toBeNull();
  });

  it("経路の点が 2 つ未満なら通さない", () => {
    const bad = day({ legs: [{ ...day().legs[0], path: [a] }] });
    expect(parsePlanDays([bad])).toBeNull();
  });

  it("緯度経度が範囲の外なら通さない", () => {
    expect(parsePlanDays([day({ spots: [{ name: "x", lat: 91, lng: 0 }] })])).toBeNull();
  });

  it("宿の URL は http か https だけ", () => {
    const hotel = (url: string) => day({ lodging: { name: "高山", ...b, hotel: { name: "宿", url } } });
    expect(parsePlanDays([hotel("https://www.google.com/maps")])).not.toBeNull();
    expect(parsePlanDays([hotel("javascript:alert(1)")])).toBeNull();
  });

  it("日数が多すぎれば通さない", () => {
    expect(parsePlanDays(Array.from({ length: MAX_DAYS + 1 }, () => day()))).toBeNull();
  });

  it("地名の前後の空白は取る", () => {
    const parsed = parsePlanDays([day({ spots: [{ name: "  兼六園 ", ...b }] })]);
    expect(parsed?.[0].spots[0].name).toBe("兼六園");
  });
});

describe("parsePlanDays（経路の線の出どころ）", () => {
  it("線の出どころ（routes_api・transitous・straight）は通り、なくても通る", () => {
    for (const pathSource of ["routes_api", "transitous", "straight"]) {
      const ok = day({ legs: [{ ...day().legs[0], pathSource }] });
      expect(parsePlanDays([ok])).toEqual([ok]);
    }
    expect(parsePlanDays([day()])).toEqual([day()]);
  });

  it("知らない出どころは通さない", () => {
    expect(parsePlanDays([day({ legs: [{ ...day().legs[0], pathSource: "guess" }] })])).toBeNull();
  });
});

describe("parsePlanDays（選んだ宿）", () => {
  const hotel = { name: "金沢ホテル", url: "https://maps.google.com/?cid=1" };

  it("宿の Places の ID と位置は、入れても入れなくても通る", () => {
    for (const h of [hotel, { ...hotel, placeId: "ChIJ_abc-123", lat: 36.57, lng: 136.65 }]) {
      const ok = day({ lodging: { name: "金沢", ...b, hotel: h } });
      expect(parsePlanDays([ok])).toEqual([ok]);
    }
  });

  it("緯度と経度の片方だけ・変な ID は通さない", () => {
    expect(parsePlanDays([day({ lodging: { name: "金沢", ...b, hotel: { ...hotel, lat: 36.57 } } })])).toBeNull();
    expect(parsePlanDays([day({ lodging: { name: "金沢", ...b, hotel: { ...hotel, placeId: "a/b" } } })])).toBeNull();
  });
});
