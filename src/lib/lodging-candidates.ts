// 地図に出す宿の候補（宿の候補マーク。プラン作りの段階 5）。
// 最後に出した宿の候補カードの中身を、AI のツールから届く出来事（plan-events.ts）で入れ替える。
// 宿を選んだら、候補は役目を終えるので消す。地図に出すのは、候補を探したプランを地図に出しているときだけ。

import type { Plan } from "./plan";
import type { ChatWidget, PlanEvent } from "./plan-events";

export type LodgingCandidates = Extract<ChatWidget, { kind: "lodging_options" }> | null;

export function nextLodgingCandidates(current: LodgingCandidates, event: PlanEvent): LodgingCandidates {
  if (event.type === "widget") return event.widget.kind === "lodging_options" ? event.widget : current;
  if (!current) return null;
  if (event.type === "close_trip") return null;
  if (event.type === "plan_removed") return event.planId === current.planId ? null : current;
  if (event.type === "trips") {
    const plan = event.plans.find((p) => p.id === current.planId);
    if (!plan) return current;
    const lodging = plan.days[current.day - 1]?.lodging;
    // その日に泊まらなくなった、または候補の中から宿を選んだ
    if (!lodging) return null;
    const chosen = lodging.hotel?.placeId;
    return chosen && current.options.some((o) => o.placeId === chosen) ? null : current;
  }
  return current;
}

// 地図に出す候補。候補を探したプランを地図に出しているときだけ
export function visibleLodgingCandidates(current: LodgingCandidates, shownPlan: Plan | null): LodgingCandidates {
  return current && shownPlan?.id === current.planId ? current : null;
}
