import { describe, expect, it, vi } from "vitest";
import type { PlanDay } from "./plan";
import { addMissingLegs, buildPlanDays, carryHotels, draftDaysSchema, toDraftDays, type DraftDays } from "./plan-builder";
import { parsePlanDays } from "./plan-schema";

const coords: Record<string, { lat: number; lng: number }> = {
  横浜駅: { lat: 35.46, lng: 139.62 },
  金沢: { lat: 36.57, lng: 136.64 },
  兼六園: { lat: 36.56, lng: 136.66 },
  高山: { lat: 36.14, lng: 137.25 },
};

const resolve = vi.fn(async (name: string) => coords[name] ?? null);

const draft: DraftDays = [
  {
    spots: ["兼六園"],
    legs: [{ from: "横浜駅", to: "金沢", mode: "train", minutes: 160, yen: 14000 }],
    lodging: "金沢",
  },
  {
    spots: [],
    legs: [{ from: "金沢", to: "横浜駅", mode: "train", minutes: 160, yen: 14000 }],
    lodging: null,
  },
];

describe("buildPlanDays", () => {
  it("地名から緯度経度を求めて、保存する形に組み立てる。経路は区間の 2 点を結ぶ", async () => {
    const result = await buildPlanDays(draft, resolve);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.days[0]).toEqual({
      spots: [{ name: "兼六園", lat: 36.56, lng: 136.66 }],
      legs: [
        {
          from: "横浜駅",
          to: "金沢",
          mode: "train",
          minutes: 160,
          yen: 14000,
          source: "ai_estimate",
          path: [
            { lat: 35.46, lng: 139.62 },
            { lat: 36.57, lng: 136.64 },
          ],
        },
      ],
      lodging: { name: "金沢", lat: 36.57, lng: 136.64 },
    });
    expect(result.days[1].lodging).toBeNull();
    // 保存する前の形の確かめにも通る
    expect(parsePlanDays(result.days)).toEqual(result.days);
  });

  it("同じ地名は 1 回だけ探す", async () => {
    resolve.mockClear();
    await buildPlanDays(draft, resolve);
    const names = resolve.mock.calls.map(([n]) => n);
    expect(names.sort()).toEqual(["兼六園", "横浜駅", "金沢"]);
  });

  it("見つからない地名があれば、全部を挙げて断る", async () => {
    const result = await buildPlanDays(
      [{ spots: ["どこか"], legs: [{ from: "横浜駅", to: "なにか", mode: "car", minutes: 10, yen: 0 }], lodging: null }],
      resolve,
    );
    expect(result).toEqual({ ok: false, unresolved: ["どこか", "なにか"], error: expect.stringContaining("どこか、なにか") });
  });
});

describe("draftDaysSchema", () => {
  it("空の予定は受け付けない", () => {
    expect(draftDaysSchema.safeParse([]).success).toBe(false);
  });
  it("知らない交通手段は受け付けない", () => {
    const bad = [{ spots: [], legs: [{ from: "a", to: "b", mode: "bus", minutes: 1, yen: 1 }], lodging: null }];
    expect(draftDaysSchema.safeParse(bad).success).toBe(false);
  });
});

describe("carryHotels", () => {
  const hotel = { name: "金沢ホテル", url: "https://maps.google.com/?cid=1", placeId: "A1", lat: 36.57, lng: 136.65 };
  const night = (name: string, withHotel = false): PlanDay => ({
    spots: [],
    legs: [],
    lodging: { name, lat: 36.578, lng: 136.648, ...(withHotel ? { hotel } : {}) },
  });

  it("同じ日に同じ泊まる地域なら、前に選んだ宿を引き継ぐ", () => {
    expect(carryHotels([night("金沢駅", true)], [night("金沢駅")])[0].lodging?.hotel).toEqual(hotel);
  });

  it("泊まる地域が変わった・泊まらなくなった・日が増えたなら、引き継がない", () => {
    expect(carryHotels([night("金沢駅", true)], [night("和倉温泉")])[0].lodging?.hotel).toBeUndefined();
    expect(carryHotels([night("金沢駅", true)], [{ spots: [], legs: [], lodging: null }])[0].lodging).toBeNull();
    expect(carryHotels([], [night("金沢駅")])[0].lodging?.hotel).toBeUndefined();
  });
});

describe("toDraftDays", () => {
  it("組み立てたプランを、AI が書いた形に戻せる", async () => {
    const result = await buildPlanDays(draft, resolve);
    if (!result.ok) throw new Error(result.error);
    expect(toDraftDays(result.days)).toEqual(draft);
    expect(draftDaysSchema.safeParse(toDraftDays(result.days)).success).toBe(true);
  });
});

describe("addMissingLegs", () => {
  const at = (name: string, lat: number, lng: number) => ({ name, lat, lng });
  const station = at("金沢駅", 36.578, 136.648);
  const day: PlanDay = {
    spots: [at("兼六園", 36.562, 136.662), at("ひがし茶屋街", 36.572, 136.666)],
    legs: [
      { from: "上野駅", to: "金沢駅", mode: "train", minutes: 165, yen: 14000, source: "ai_estimate", path: [at("上野駅", 35.71, 139.78), station] },
    ],
    lodging: null,
  };

  it("駅から最初の場所、場所から次の場所の区間が抜けていたら、車で補う", () => {
    const out = addMissingLegs(day);
    expect(out.legs.slice(1).map((l) => [l.from, l.to, l.mode])).toEqual([
      ["金沢駅", "兼六園", "car"],
      ["兼六園", "ひがし茶屋街", "car"],
    ]);
    expect(out.legs[1].minutes).toBeGreaterThan(0);
    expect(out.legs[1].path).toHaveLength(2);
  });

  it("区間がそろっていれば、そのまま返す", () => {
    const full = addMissingLegs(day);
    expect(addMissingLegs(full)).toBe(full);
  });
});
