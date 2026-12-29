import { mainPlanOf, type OpenTrip, type Plan, type Trip } from "./plan";
import type { PlanEvent } from "./plan-events";

// 画面が持つ、旅行とプランの状態（PlansProvider）。AI のツールが送ってくる出来事（plan-events.ts）と、
// 画面の操作の両方が、同じこの状態を変える。
// 画面に要るのは、会話に出てきた旅行とプランだけなので、届いたものを足していく（全部を読み直さない）。

export type PlanState = {
  trips: Trip[];
  plans: Plan[];
  open: OpenTrip; // 開いている旅行。アプリ全体で 1 つだけ
  closedCount: number; // 旅行を閉じた回数。増えたら、AI パネルはそれより前の会話を AI に送らない
  shownId: string | null; // 開いている旅行のうち、選んで地図に出したプラン。選んでいなければ null（shownPlanOf が決める）
};

export const EMPTY_PLAN_STATE: PlanState = { trips: [], plans: [], open: { kind: "none" }, closedCount: 0, shownId: null };

// 同じ id のものは新しいほうに置き換え、ないものは後ろに足す（並び順は保つ）
function upsert<T extends { id: string }>(list: T[], items: T[]): T[] {
  if (items.length === 0) return list;
  const incoming = new Map(items.map((x) => [x.id, x]));
  const out = list.map((x) => incoming.get(x.id) ?? x);
  for (const x of items) if (!list.some((y) => y.id === x.id)) out.push(x);
  return out;
}

export function openTripId(state: PlanState): string | null {
  return state.open.kind === "trip" ? state.open.tripId : null;
}

// 地図に出すプラン。選んだプランがなければ、開いている旅行の決定したプラン（なければ最初のプラン）
export function shownPlanOf(state: PlanState): Plan | null {
  const tripId = openTripId(state);
  if (!tripId) return null;
  return state.plans.find((p) => p.id === state.shownId && p.tripId === tripId) ?? mainPlanOf(tripId, state.plans);
}

export function applyPlanEvent(state: PlanState, event: PlanEvent): PlanState {
  switch (event.type) {
    case "start_draft":
      // 旅行を開いているときは、そのままにする（AI が相談の途中で呼んでも、開いている旅行を見失わない）
      return state.open.kind === "none" ? { ...state, open: { kind: "draft" }, shownId: null } : state;
    case "open_trip": {
      // まだ届いていない旅行は開けないので、そのままにする
      if (!state.trips.some((t) => t.id === event.tripId)) return state;
      return openTripId(state) === event.tripId ? state : { ...state, open: { kind: "trip", tripId: event.tripId }, shownId: null };
    }
    case "close_trip":
      return state.open.kind === "none" ? state : { ...state, open: { kind: "none" }, closedCount: state.closedCount + 1, shownId: null };
    case "trips":
      return { ...state, trips: upsert(state.trips, event.trips), plans: upsert(state.plans, event.plans) };
    case "trip_removed": {
      const removed = new Set(state.plans.filter((p) => p.tripId === event.tripId).map((p) => p.id));
      const closes = openTripId(state) === event.tripId;
      return {
        trips: state.trips.filter((t) => t.id !== event.tripId),
        plans: state.plans.filter((p) => !removed.has(p.id)),
        open: closes ? { kind: "none" } : state.open,
        closedCount: state.closedCount + (closes ? 1 : 0),
        shownId: state.shownId && removed.has(state.shownId) ? null : state.shownId,
      };
    }
    case "plan_removed":
      return {
        ...state,
        plans: state.plans.filter((p) => p.id !== event.planId),
        shownId: state.shownId === event.planId ? null : state.shownId,
      };
    case "show_plan": {
      // まだ届いていないプランは出せないので、そのままにする。出すプランの旅行を開く
      const plan = state.plans.find((p) => p.id === event.planId);
      return plan ? { ...state, open: { kind: "trip", tripId: plan.tripId }, shownId: plan.id } : state;
    }
    case "widget":
      return state; // 会話欄の部品は AI パネルが持つ
  }
}
