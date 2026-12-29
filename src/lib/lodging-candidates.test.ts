import { describe, expect, it } from "vitest";
import { nextLodgingCandidates, visibleLodgingCandidates, type LodgingCandidates } from "./lodging-candidates";
import type { LodgingOption, Plan, PlanDay } from "./plan";

const option = (placeId: string): LodgingOption => ({
  placeId,
  name: `宿 ${placeId}`,
  rating: 4,
  ratingCount: 10,
  lat: 36.58,
  lng: 136.65,
  url: `https://maps.google.com/?cid=${placeId}`,
});

const candidates: LodgingCandidates = { kind: "lodging_options", planId: "p1", day: 1, area: "金沢駅", options: [option("A1"), option("A2")] };

const area = { name: "金沢駅", lat: 36.578, lng: 136.648 };
const plan = (days: PlanDay[], id = "p1"): Plan => ({ id, tripId: "t1", name: "電車", status: "draft", days });
const night = (hotelPlaceId?: string): PlanDay => ({
  spots: [],
  legs: [],
  lodging: hotelPlaceId ? { ...area, hotel: { name: "宿", url: "https://maps.google.com/", placeId: hotelPlaceId } } : area,
});

describe("nextLodgingCandidates", () => {
  it("宿の候補カードが届いたら、それを地図に出す候補にする（前の候補とは入れ替える）", () => {
    expect(nextLodgingCandidates(null, { type: "widget", widget: candidates! })).toEqual(candidates);
    const other = { ...candidates!, day: 2 };
    expect(nextLodgingCandidates(candidates, { type: "widget", widget: other })).toEqual(other);
  });

  it("ほかの部品が届いても変えない", () => {
    expect(nextLodgingCandidates(candidates, { type: "widget", widget: { kind: "comparison", planIds: ["p1"] } })).toBe(candidates);
  });

  it("候補の中から宿を選んだら消す", () => {
    expect(nextLodgingCandidates(candidates, { type: "trips", trips: [], plans: [plan([night("A2")])] })).toBeNull();
  });

  it("まだ選んでいない・候補にない宿のままなら残す", () => {
    expect(nextLodgingCandidates(candidates, { type: "trips", trips: [], plans: [plan([night()])] })).toBe(candidates);
    expect(nextLodgingCandidates(candidates, { type: "trips", trips: [], plans: [plan([night("ZZ")])] })).toBe(candidates);
    expect(nextLodgingCandidates(candidates, { type: "trips", trips: [], plans: [plan([night("A1")], "p2")] })).toBe(candidates);
  });

  it("その日に泊まらなくなったら消す", () => {
    expect(nextLodgingCandidates(candidates, { type: "trips", trips: [], plans: [plan([{ spots: [], legs: [], lodging: null }])] })).toBeNull();
  });

  it("候補を探したプランを消したら消す", () => {
    expect(nextLodgingCandidates(candidates, { type: "plan_removed", planId: "p1" })).toBeNull();
    expect(nextLodgingCandidates(candidates, { type: "plan_removed", planId: "p2" })).toBe(candidates);
  });

  it("候補がなければ、ほかの出来事では何も出さない", () => {
    expect(nextLodgingCandidates(null, { type: "show_plan", planId: "p1" })).toBeNull();
  });
});

describe("nextLodgingCandidates（旅行を閉じる）", () => {
  it("旅行を閉じたら消す", () => {
    expect(nextLodgingCandidates(candidates, { type: "close_trip" })).toBeNull();
  });
});

describe("visibleLodgingCandidates", () => {
  it("候補を探したプランを地図に出しているときだけ出す", () => {
    expect(visibleLodgingCandidates(candidates, plan([], "p1"))).toBe(candidates);
    expect(visibleLodgingCandidates(candidates, plan([], "p2"))).toBeNull();
    expect(visibleLodgingCandidates(candidates, null)).toBeNull();
    expect(visibleLodgingCandidates(null, plan([], "p1"))).toBeNull();
  });
});
