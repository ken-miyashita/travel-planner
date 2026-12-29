import { describe, expect, it } from "vitest";
import type { Plan, Trip } from "./plan";
import { EMPTY_PLAN_STATE, applyPlanEvent, shownPlanOf, type PlanState } from "./plan-state";

const trip = (id: string, name = id): Trip => ({ id, name, status: "planning", origin: { name: "横浜駅", lat: 35.46, lng: 139.62 }, when: null });
const plan = (id: string, tripId: string, name = id): Plan => ({ id, tripId, name, status: "draft", days: [] });

const base: PlanState = {
  ...EMPTY_PLAN_STATE,
  trips: [trip("t1"), trip("t2")],
  plans: [plan("p1", "t1"), plan("p2", "t1"), plan("p3", "t2")],
  shownId: "p1",
};

describe("applyPlanEvent", () => {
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

describe("開いている旅行", () => {
  const opened: PlanState = { ...base, open: { kind: "trip", tripId: "t1" } };

  it("はじめは、なし", () => {
    expect(EMPTY_PLAN_STATE.open).toEqual({ kind: "none" });
    expect(shownPlanOf(EMPTY_PLAN_STATE)).toBeNull();
  });

  it("start_draft で下書きを開く。旅行を開いているときは、そのままにする", () => {
    expect(applyPlanEvent(EMPTY_PLAN_STATE, { type: "start_draft" }).open).toEqual({ kind: "draft" });
    expect(applyPlanEvent(opened, { type: "start_draft" })).toBe(opened);
  });

  it("下書きのあとで旅行が作られると、その旅行が開く。プランがなくてもよい", () => {
    let s = applyPlanEvent(EMPTY_PLAN_STATE, { type: "start_draft" });
    s = applyPlanEvent(s, { type: "trips", trips: [trip("t9")], plans: [] });
    expect(s.open).toEqual({ kind: "draft" }); // 届いただけでは開かない
    s = applyPlanEvent(s, { type: "open_trip", tripId: "t9" });
    expect(s.open).toEqual({ kind: "trip", tripId: "t9" });
    expect(shownPlanOf(s)).toBeNull();
  });

  it("open_trip は、届いていない旅行なら何もしない。同じ旅行なら、選んだプランを変えない", () => {
    expect(applyPlanEvent(opened, { type: "open_trip", tripId: "unknown" })).toBe(opened);
    const second: PlanState = { ...opened, shownId: "p2" };
    expect(applyPlanEvent(second, { type: "open_trip", tripId: "t1" }).shownId).toBe("p2");
  });

  it("close_trip で閉じる。旅行とプランは消さない", () => {
    const next = applyPlanEvent(opened, { type: "close_trip" });
    expect(next.open).toEqual({ kind: "none" });
    expect(shownPlanOf(next)).toBeNull();
    expect(next.trips).toBe(opened.trips);
    expect(next.plans).toBe(opened.plans);
  });

  it("show_plan は、そのプランの旅行を開く", () => {
    const next = applyPlanEvent(opened, { type: "show_plan", planId: "p3" });
    expect(next.open).toEqual({ kind: "trip", tripId: "t2" });
    expect(shownPlanOf(next)?.id).toBe("p3");
  });

  it("開いている旅行を消したら、なしになる。別の旅行を消しても変わらない", () => {
    expect(applyPlanEvent(opened, { type: "trip_removed", tripId: "t1" }).open).toEqual({ kind: "none" });
    expect(applyPlanEvent(opened, { type: "trip_removed", tripId: "t2" }).open).toEqual(opened.open);
  });

  it("出しているプランを消したら、旅行は開いたまま、残りのプラン（決定したものが先）を出す", () => {
    const withDecided: PlanState = { ...opened, plans: [...opened.plans, { ...plan("p4", "t1"), status: "decided" }] };
    const next = applyPlanEvent(withDecided, { type: "plan_removed", planId: "p1" });
    expect(next.open).toEqual(opened.open);
    expect(shownPlanOf(next)?.id).toBe("p4");
  });

  it("閉じた回数を数える。閉じるものがないとき・別の旅行に変えたとき・別の旅行を消したときは数えない", () => {
    expect(applyPlanEvent(opened, { type: "close_trip" }).closedCount).toBe(1);
    expect(applyPlanEvent(opened, { type: "trip_removed", tripId: "t1" }).closedCount).toBe(1);
    expect(applyPlanEvent(EMPTY_PLAN_STATE, { type: "close_trip" }).closedCount).toBe(0);
    expect(applyPlanEvent(opened, { type: "show_plan", planId: "p3" }).closedCount).toBe(0);
    expect(applyPlanEvent(opened, { type: "trip_removed", tripId: "t2" }).closedCount).toBe(0);
  });
});
