import type { Plan, Trip } from "./plan";
import type { PlanEvent } from "./plan-events";

// 画面が持つ、旅行とプランの状態（PlansProvider）。AI のツールが送ってくる出来事（plan-events.ts）で変える。
// 画面に要るのは、会話に出てきた旅行とプランだけなので、届いたものを足していく（全部を読み直さない）。

export type PlanState = {
  trips: Trip[];
  plans: Plan[];
  shownId: string | null; // プランカードと地図に出しているプラン
  planning: boolean; // プラン作りを始めたか（AI パネルに「プラン作り中」と出す）
};

export const EMPTY_PLAN_STATE: PlanState = { trips: [], plans: [], shownId: null, planning: false };

// 同じ id のものは新しいほうに置き換え、ないものは後ろに足す（並び順は保つ）
function upsert<T extends { id: string }>(list: T[], items: T[]): T[] {
  if (items.length === 0) return list;
  const incoming = new Map(items.map((x) => [x.id, x]));
  const out = list.map((x) => incoming.get(x.id) ?? x);
  for (const x of items) if (!list.some((y) => y.id === x.id)) out.push(x);
  return out;
}

export function applyPlanEvent(state: PlanState, event: PlanEvent): PlanState {
  switch (event.type) {
    case "planning":
      return state.planning ? state : { ...state, planning: true };
    case "trips":
      return { ...state, trips: upsert(state.trips, event.trips), plans: upsert(state.plans, event.plans) };
    case "trip_removed": {
      const removed = new Set(state.plans.filter((p) => p.tripId === event.tripId).map((p) => p.id));
      return {
        ...state,
        trips: state.trips.filter((t) => t.id !== event.tripId),
        plans: state.plans.filter((p) => !removed.has(p.id)),
        shownId: state.shownId && removed.has(state.shownId) ? null : state.shownId,
      };
    }
    case "plan_removed":
      return {
        ...state,
        plans: state.plans.filter((p) => p.id !== event.planId),
        shownId: state.shownId === event.planId ? null : state.shownId,
      };
    case "show_plan":
      // まだ届いていないプランは出せないので、そのままにする
      return state.plans.some((p) => p.id === event.planId) ? { ...state, shownId: event.planId } : state;
    case "widget":
      return state; // 会話欄の部品は AI パネルが持つ
  }
}
