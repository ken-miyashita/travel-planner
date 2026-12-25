"use client";

import { createContext, useCallback, useContext, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { mainPlanOf, type Plan, type Trip } from "@/lib/plan";
import { SAMPLE_PLANS, SAMPLE_TRIPS } from "@/lib/plan-sample";

// 旅行とプランの状態。プランカード・AI パネルの会話欄・地図の経路から使うので、共通の親に置く
// （docs/plan-develop-interactive-planning.md）。地図に出すプランは 1 つだけ（shownPlan）。
//
// 段階 1 では、まだ AI ともデータベースともつないでいない。手元（npm run dev）で地図画面を
// ?plan-sample 付きで開いたときだけ、見本の旅行とプラン（lib/plan-sample.ts）を入れて出す。

type Plans = {
  trips: Trip[]; // 会話に出てきた旅行（旅行一覧で使う）
  plans: Plan[]; // それらの旅行のプラン（比較表で使う）
  shownTrip: Trip | null; // 地図に出しているプランの旅行
  shownPlan: Plan | null; // プランカードと地図に出しているプラン
  showPlan: (planId: string) => void;
  showTrip: (tripId: string) => void; // 旅行の決定したプラン（なければ最初のプラン）を出す
  sample: boolean; // 見本を出しているか
  // プランカードの高さ。地図画面の左の列で、ポップアップ列をプランカードの下から始めるために使う（0 なら出ていない）
  planCardHeight: number;
  setPlanCardHeight: (height: number) => void;
};

const PlansContext = createContext<Plans | null>(null);

const noopSubscribe = () => () => {};
const NO_TRIPS: Trip[] = [];
const NO_PLANS: Plan[] = [];

function readSampleFlag(): boolean {
  return process.env.NODE_ENV === "development" && new URLSearchParams(window.location.search).has("plan-sample");
}

export function PlansProvider({ children }: { children: ReactNode }) {
  // URL はブラウザの中でしか分からない（サーバーでの描画では false）
  const sample = useSyncExternalStore(noopSubscribe, readSampleFlag, () => false);
  const trips = sample ? SAMPLE_TRIPS : NO_TRIPS;
  const plans = sample ? SAMPLE_PLANS : NO_PLANS;
  const [shownId, setShownId] = useState<string | null>(null);
  const [planCardHeight, setPlanCardHeight] = useState(0);
  const shownPlan = plans.find((p) => p.id === shownId) ?? plans[0] ?? null;
  const shownTrip = (shownPlan && trips.find((t) => t.id === shownPlan.tripId)) ?? null;
  const showPlan = useCallback((planId: string) => setShownId(planId), []);
  const showTrip = useCallback(
    (tripId: string) => {
      const plan = mainPlanOf(tripId, plans);
      if (plan) setShownId(plan.id);
    },
    [plans],
  );
  const value = useMemo(
    () => ({ trips, plans, shownTrip, shownPlan, showPlan, showTrip, sample, planCardHeight, setPlanCardHeight }),
    [trips, plans, shownTrip, shownPlan, showPlan, showTrip, sample, planCardHeight],
  );
  return <PlansContext.Provider value={value}>{children}</PlansContext.Provider>;
}

export function usePlans(): Plans {
  const value = useContext(PlansContext);
  if (!value) throw new Error("PlansProvider の中で使ってください");
  return value;
}
