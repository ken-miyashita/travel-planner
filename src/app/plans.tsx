"use client";

import { createContext, useCallback, useContext, useMemo, useReducer, useState, useSyncExternalStore, type ReactNode } from "react";
import { mainPlanOf, type Plan, type Trip } from "@/lib/plan";
import type { PlanEvent } from "@/lib/plan-events";
import { SAMPLE_PLANS, SAMPLE_TRIPS } from "@/lib/plan-sample";
import { nextLodgingCandidates, visibleLodgingCandidates, type LodgingCandidates } from "@/lib/lodging-candidates";
import { EMPTY_PLAN_STATE, applyPlanEvent } from "@/lib/plan-state";

// 旅行とプランの状態。プランカード・AI パネルの会話欄・地図の経路から使うので、共通の親に置く
// （docs/plan-develop-interactive-planning.md）。地図に出すプランは 1 つだけ（shownPlan）。
//
// 中身は、AI のツールが送ってくる出来事（lib/plan-events.ts）で変える（段階 3。applyPlanEvent）。
// 会話に出てきた旅行とプランだけを持ち、ページを閉じたら消える（保存先はデータベース）。
//
// 手元（npm run dev）で地図画面を ?plan-sample 付きで開いたときは、見本の旅行とプラン
// （lib/plan-sample.ts）を出す（画面の見た目を確かめる用）。

type Plans = {
  trips: Trip[]; // 会話に出てきた旅行（旅行一覧で使う）
  plans: Plan[]; // それらの旅行のプラン（比較表で使う）
  shownTrip: Trip | null; // 地図に出しているプランの旅行
  shownPlan: Plan | null; // プランカードと地図に出しているプラン
  showPlan: (planId: string) => void;
  showTrip: (tripId: string) => void; // 旅行の決定したプラン（なければ最初のプラン）を出す
  sample: boolean; // 見本を出しているか
  planning: boolean; // プラン作り中か（AI がプラン作りを始めた）
  applyEvent: (event: PlanEvent) => void; // AI のツールから届いた出来事を反映する
  lodgingCandidates: LodgingCandidates; // 地図に出す宿の候補（地図に出しているプランの候補だけ）
  // プランカードの高さ。地図画面の左の列で、ポップアップ列をプランカードの下から始めるために使う（0 なら出ていない）
  planCardHeight: number;
  setPlanCardHeight: (height: number) => void;
};

const PlansContext = createContext<Plans | null>(null);

const noopSubscribe = () => () => {};

function readSampleFlag(): boolean {
  return process.env.NODE_ENV === "development" && new URLSearchParams(window.location.search).has("plan-sample");
}

// 旅行一覧の「検討」から来たときは、その旅行とプランを最初から持ち、決定したプラン（なければ最初のプラン）を出す
export type InitialPlans = { trips: Trip[]; plans: Plan[] };

export function PlansProvider({ children, initial }: { children: ReactNode; initial?: InitialPlans }) {
  // URL はブラウザの中でしか分からない（サーバーでの描画では false）
  const sample = useSyncExternalStore(noopSubscribe, readSampleFlag, () => false);
  const [state, dispatch] = useReducer(applyPlanEvent, initial, (init) => {
    if (!init || init.plans.length === 0) return EMPTY_PLAN_STATE;
    const main = mainPlanOf(init.plans[0].tripId, init.plans);
    return { ...EMPTY_PLAN_STATE, trips: init.trips, plans: init.plans, shownId: main?.id ?? null };
  });
  const trips = sample ? SAMPLE_TRIPS : state.trips;
  const plans = sample ? SAMPLE_PLANS : state.plans;
  // 見本では、画面で選んだプランを出す（はじめは最初のプラン）
  const [sampleShownId, setSampleShownId] = useState<string | null>(null);
  const [planCardHeight, setPlanCardHeight] = useState(0);
  const [candidates, setCandidates] = useState<LodgingCandidates>(null);
  const applyEvent = useCallback((event: PlanEvent) => {
    dispatch(event);
    setCandidates((current) => nextLodgingCandidates(current, event));
  }, []);
  const shownPlan = sample
    ? (plans.find((p) => p.id === sampleShownId) ?? plans[0] ?? null)
    : (plans.find((p) => p.id === state.shownId) ?? null);
  const shownTrip = (shownPlan && trips.find((t) => t.id === shownPlan.tripId)) ?? null;
  const showPlan = useCallback(
    (planId: string) => (sample ? setSampleShownId(planId) : dispatch({ type: "show_plan", planId })),
    [sample],
  );
  const showTrip = useCallback(
    (tripId: string) => {
      const plan = mainPlanOf(tripId, plans);
      if (plan) showPlan(plan.id);
    },
    [plans, showPlan],
  );
  const value = useMemo(
    () => ({
      trips,
      plans,
      shownTrip,
      shownPlan,
      showPlan,
      showTrip,
      sample,
      planning: state.planning,
      applyEvent,
      lodgingCandidates: visibleLodgingCandidates(candidates, shownPlan),
      planCardHeight,
      setPlanCardHeight,
    }),
    [trips, plans, shownTrip, shownPlan, showPlan, showTrip, sample, state.planning, applyEvent, candidates, planCardHeight],
  );
  return <PlansContext.Provider value={value}>{children}</PlansContext.Provider>;
}

export function usePlans(): Plans {
  const value = useContext(PlansContext);
  if (!value) throw new Error("PlansProvider の中で使ってください");
  return value;
}
