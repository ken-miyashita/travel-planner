import { describe, expect, it } from "vitest";
import type { Plan, Trip } from "./plan";
import { EMPTY_PLAN_STATE, applyPlanEvent, type PlanState } from "./plan-state";

const trip = (id: string, name = id): Trip => ({ id, name, status: "planning", origin: { name: "横浜駅", lat: 35.46, lng: 139.62 }, when: null });
const plan = (id: string, tripId: string, name = id): Plan => ({ id, tripId, name, status: "draft", days: [] });

const base: PlanState = {
  trips: [trip("t1"), trip("t2")],
  plans: [plan("p1", "t1"), plan("p2", "t1"), plan("p3", "t2")],
  shownId: "p1",
  planning: false,
};

describe("applyPlanEvent", () => {
  it("planning でプラン作り中になる", () => {
    expect(applyPlanEvent(EMPTY_PLAN_STATE, { type: "planning" }).planning).toBe(true);
  });

  it("trips は、同じ id を置き換え、新しいものを後ろに足す。届かなかったプランは消さない", () => {
    const next = applyPlanEvent(base, {
      type: "trips",
      trips: [trip("t1", "北陸旅行"), trip("t3")],
      plans: [plan("p2", "t1", "自家用車"), plan("p4", "t3")],
    });
    expect(next.trips.map((t) => t.name)).toEqual(["北陸旅行", "t2", "t3"]);
    expect(next.plans.map((p) => `${p.id}:${p.name}`)).toEqual(["p1:p1", "p2:自家用車", "p3:p3", "p4:p4"]);
    expect(next.shownId).toBe("p1");
  });

  it("trip_removed で旅行とそのプランを消し、出していたプランなら外す", () => {
    const next = applyPlanEvent(base, { type: "trip_removed", tripId: "t1" });
    expect(next.trips.map((t) => t.id)).toEqual(["t2"]);
    expect(next.plans.map((p) => p.id)).toEqual(["p3"]);
    expect(next.shownId).toBeNull();
  });

  it("plan_removed でプランを消す。出していないプランなら、出しているものはそのまま", () => {
    const next = applyPlanEvent(base, { type: "plan_removed", planId: "p2" });
    expect(next.plans.map((p) => p.id)).toEqual(["p1", "p3"]);
    expect(next.shownId).toBe("p1");
    expect(applyPlanEvent(base, { type: "plan_removed", planId: "p1" }).shownId).toBeNull();
  });

  it("show_plan は、持っているプランだけを出す", () => {
    expect(applyPlanEvent(base, { type: "show_plan", planId: "p3" }).shownId).toBe("p3");
    expect(applyPlanEvent(base, { type: "show_plan", planId: "unknown" }).shownId).toBe("p1");
  });

  it("trips と show_plan を続けて受けると、新しいプランを出せる", () => {
    let s = applyPlanEvent(EMPTY_PLAN_STATE, { type: "trips", trips: [trip("t1")], plans: [plan("p1", "t1")] });
    s = applyPlanEvent(s, { type: "show_plan", planId: "p1" });
    expect(s.shownId).toBe("p1");
  });

  it("widget では状態を変えない", () => {
    expect(applyPlanEvent(base, { type: "widget", widget: { kind: "trip_list", tripIds: [] } })).toBe(base);
  });
});
