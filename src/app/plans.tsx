"use client";

import { createContext, useCallback, useContext, useMemo, useReducer, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { nextLodgingCandidates, visibleLodgingCandidates, type LodgingCandidates } from "@/lib/lodging-candidates";
import { mainPlanOf, type OpenTrip, type Plan, type Trip } from "@/lib/plan";
import type { PlanEvent } from "@/lib/plan-events";
import { SAMPLE_PLANS, SAMPLE_TRIPS } from "@/lib/plan-sample";
import { EMPTY_PLAN_STATE, applyPlanEvent, openTripId, shownPlanOf, type PlanState } from "@/lib/plan-state";

// 開いている旅行と、地図に出しているプラン。プランカード（画面の左の列）・地図の経路・AI パネルから使う。
// 画面を移っても残るよう、アプリ全体の親（layout.tsx）に置く。開いている旅行は 1 つ、地図に出すプランも 1 つだけ。
//
// AI のツールが作った・直した旅行とプランは、AI パネルが applyEvent で反映する（docs/plan-develop-chat-mode.md）。
// 画面の操作は、AI を通さずに同じ状態を変える。別の旅行に変わるときは uiChanges を増やし、
// AI パネルが進行中の返答を止める（遅れて届いた結果で、閉じた旅行がまた開かないように）。
//
// 見本のプラン（plan-sample.ts）は、手元（npm run dev）で URL に plan-sample を付けたときだけ使う
// （例: http://localhost:3000/?plan-sample）。AI やデータベースなしで見た目を確かめるため。

type Plans = {
  trips: Trip[]; // 会話に出てきた旅行（旅行一覧で使う）
  plans: Plan[]; // それらの旅行のプラン（比較表で使う）
  openTrip: OpenTrip; // 開いている旅行（なし・下書き・保存した旅行）
  shownTrip: Trip | null; // 開いている、保存した旅行
  shownPlan: Plan | null; // プランカードと地図に出しているプラン。まだなければ null
  showPlan: (planId: string) => void; // プランを出す（そのプランの旅行を開く）
  showTrip: (tripId: string) => void; // 旅行を開く
  openSavedTrip: (trip: Trip, plans: Plan[]) => void; // ほかの画面で読んだ旅行を開く
  closeTrip: () => void;
  startNewTrip: () => void; // 開いている旅行を閉じて、新しい旅行の下書きを開く（メニューの「新規の旅行」）
  newTripCount: number; // startNewTrip を呼んだ回数。AI パネルが、増えたら開いて最初の言葉を出す
  removeTrip: (tripId: string) => void; // 旅行一覧画面で消した旅行を外す
  restoreTrip: (saved: { trip: Trip; plans: Plan[] } | null) => boolean; // アプリを読み込んだとき 1 回だけ、URL の旅行を開く。開いたら true
  forgetAll: () => void;
  closedCount: number; // 旅行を閉じた回数（画面からも、AI からも）
  getUiChanges: () => number; // 画面の操作で、開いている旅行が変わった回数
  uiChanges: number; // 同じ値。変わったときに描画し直すために使う
  sample: boolean; // 見本を出しているか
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

function reducer(state: PlanState, event: PlanEvent | { type: "forget_all" }): PlanState {
  return event.type === "forget_all" ? { ...EMPTY_PLAN_STATE, closedCount: state.closedCount + 1 } : applyPlanEvent(state, event);
}

export function PlansProvider({ children }: { children: ReactNode }) {
  // URL はブラウザの中でしか分からない（サーバーでの描画では false）
  const sample = useSyncExternalStore(noopSubscribe, readSampleFlag, () => false);
  const [saved, dispatch] = useReducer(reducer, EMPTY_PLAN_STATE);
  // 見本は、はじめから最初のプランを出しておく
  const [sampleState, dispatchSample] = useReducer(applyPlanEvent, null, () =>
    applyPlanEvent({ ...EMPTY_PLAN_STATE, trips: SAMPLE_TRIPS, plans: SAMPLE_PLANS }, { type: "show_plan", planId: SAMPLE_PLANS[0].id }),
  );
  const state = sample ? sampleState : saved;
  const change = sample ? dispatchSample : dispatch;

  const [planCardHeight, setPlanCardHeight] = useState(0);
  const [candidates, setCandidates] = useState<LodgingCandidates>(null);
  const [uiChanges, setUiChanges] = useState(0);
  const uiChangesRef = useRef(0);
  const startedRef = useRef(false); // URL の旅行を開く機会が済んだか

  const applyEvent = useCallback(
    (event: PlanEvent) => {
      startedRef.current = true;
      change(event);
      setCandidates((current) => nextLodgingCandidates(current, event));
    },
    [change],
  );
  const markUiChange = useCallback(() => {
    uiChangesRef.current += 1;
    setUiChanges(uiChangesRef.current);
  }, []);
  const getUiChanges = useCallback(() => uiChangesRef.current, []);

  const { trips, plans, open, closedCount } = state;
  const currentId = openTripId(state);
  const shownPlan = shownPlanOf(state);
  const shownTrip = trips.find((t) => t.id === currentId) ?? null;

  const showPlan = useCallback(
    (planId: string) => {
      const tripId = plans.find((p) => p.id === planId)?.tripId;
      if (!tripId) return;
      if (tripId !== currentId) markUiChange();
      applyEvent({ type: "show_plan", planId });
    },
    [plans, currentId, markUiChange, applyEvent],
  );
  const showTrip = useCallback(
    (tripId: string) => {
      const plan = mainPlanOf(tripId, plans);
      if (plan) return showPlan(plan.id);
      if (tripId !== currentId) markUiChange();
      applyEvent({ type: "open_trip", tripId });
    },
    [plans, currentId, showPlan, markUiChange, applyEvent],
  );
  const openSavedTrip = useCallback(
    (trip: Trip, tripPlans: Plan[]) => {
      if (trip.id !== currentId) markUiChange();
      applyEvent({ type: "trips", trips: [trip], plans: tripPlans });
      const plan = mainPlanOf(trip.id, tripPlans);
      applyEvent(plan ? { type: "show_plan", planId: plan.id } : { type: "open_trip", tripId: trip.id });
    },
    [currentId, markUiChange, applyEvent],
  );
  const closeTrip = useCallback(() => {
    markUiChange();
    applyEvent({ type: "close_trip" });
  }, [markUiChange, applyEvent]);
  const [newTripCount, setNewTripCount] = useState(0);
  const startNewTrip = useCallback(() => {
    closeTrip();
    applyEvent({ type: "start_draft" });
    setNewTripCount((n) => n + 1);
  }, [closeTrip, applyEvent]);
  const removeTrip = useCallback(
    (tripId: string) => {
      if (tripId === currentId) markUiChange();
      applyEvent({ type: "trip_removed", tripId });
    },
    [currentId, markUiChange, applyEvent],
  );
  const restoreTrip = useCallback(
    (found: { trip: Trip; plans: Plan[] } | null) => {
      if (startedRef.current) return false;
      startedRef.current = true;
      if (!found) return false;
      applyEvent({ type: "trips", trips: [found.trip], plans: found.plans });
      applyEvent({ type: "open_trip", tripId: found.trip.id });
      return true;
    },
    [applyEvent],
  );
  const forgetAll = useCallback(() => {
    markUiChange();
    dispatch({ type: "forget_all" });
    setCandidates(null);
  }, [markUiChange]);

  const value = useMemo(
    () => ({
      trips,
      plans,
      openTrip: open,
      shownTrip,
      shownPlan,
      showPlan,
      showTrip,
      openSavedTrip,
      closeTrip,
      startNewTrip,
      newTripCount,
      removeTrip,
      restoreTrip,
      forgetAll,
      getUiChanges,
      closedCount,
      uiChanges,
      sample,
      applyEvent,
      lodgingCandidates: visibleLodgingCandidates(candidates, shownPlan),
      planCardHeight,
      setPlanCardHeight,
    }),
    [
      trips, plans, open, shownTrip, shownPlan, showPlan, showTrip, openSavedTrip, closeTrip, startNewTrip, newTripCount, removeTrip, restoreTrip,
      forgetAll, getUiChanges, closedCount, uiChanges, sample, applyEvent, candidates, planCardHeight,
    ],
  );
  return <PlansContext.Provider value={value}>{children}</PlansContext.Provider>;
}

export function usePlans(): Plans {
  const value = useContext(PlansContext);
  if (!value) throw new Error("PlansProvider の中で使ってください");
  return value;
}
