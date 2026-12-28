"use client";

import { useLayoutEffect, useRef, useState } from "react";
import {
  PLAN_STATUS_LABEL,
  TRANSPORT_MODE_LABEL,
  TRIP_STATUS_LABEL,
  VALUE_SOURCE_LABEL,
  daySummary,
  formatDuration,
  formatLength,
  formatYen,
  planTotals,
  type Plan,
  type PlanStatus,
  type TripStatus,
} from "@/lib/plan";
import { dayColor, isStraightFallback } from "@/lib/plan-route";
import { usePlans } from "./plans";

// プランカード: 地図画面の左の列の一番上に、いま作っている・地図に出しているプランを 1 枚で出す
// （docs/ui-components.md）。ポップアップ列はこの下から始まる。旅行の名前とプランの名前を両方出す。
// 「詳しく」でプラン詳細が開く。
export function PlanCard() {
  const { shownTrip, shownPlan, plans, showPlan, setPlanCardHeight } = usePlans();
  const [openId, setOpenId] = useState<string | null>(null);
  const rootRef = useRef<HTMLElement>(null);
  const visible = Boolean(shownPlan && shownTrip);

  // 高さが変わるたびに知らせて、ポップアップ列をプランカードの下に動かす
  useLayoutEffect(() => {
    const el = rootRef.current;
    if (!visible || !el) return;
    const measure = () => setPlanCardHeight(el.offsetHeight);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => {
      observer.disconnect();
      setPlanCardHeight(0);
    };
  }, [visible, setPlanCardHeight]);

  if (!shownPlan || !shownTrip) return null;
  const plan = shownPlan;
  const trip = shownTrip;
  const open = openId === plan.id; // 別のプランに切り替えたら閉じる
  const totals = planTotals(plan);
  const tripPlans = plans.filter((p) => p.tripId === trip.id);

  return (
    // 位置と幅は、ポップアップ列（saved-pages-map.tsx の COLUMN_*）にそろえる。
    // 高さは画面の半分までに収め、あふれた分（日ごとの要約とプラン詳細）はカードの中でスクロールする。
    // メニューを開いたときはメニューが上に重なるよう、メニューより下の重なり順にする
    <section
      ref={rootRef}
      aria-label="プランカード"
      className="fixed top-16 left-4 z-10 flex max-h-[50vh] w-72 min-h-0 flex-col rounded-xl border-2 border-zinc-900 bg-white p-3 text-sm text-zinc-900 shadow-lg dark:border-zinc-100 dark:bg-zinc-950 dark:text-zinc-100"
    >
      <div className="flex flex-none items-start justify-between gap-2">
        <h3 className="min-w-0 leading-snug">
          <span className="block text-xs text-zinc-600 dark:text-zinc-400">{trip.name}</span>
          {/* 同じ旅行のプランを切り替えるドロップダウンメニュー */}
          <select
            aria-label="プランを切り替える"
            value={plan.id}
            onChange={(e) => showPlan(e.target.value)}
            className="mt-0.5 w-full max-w-full rounded border border-zinc-300 bg-white px-1 py-0.5 font-bold dark:border-zinc-700 dark:bg-zinc-950"
          >
            {tripPlans.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}（{PLAN_STATUS_LABEL[p.status]}）
              </option>
            ))}
          </select>
        </h3>
        <PlanStatusBadge status={plan.status} />
      </div>
      <p className="mt-0.5 flex-none text-xs text-zinc-600 dark:text-zinc-400">
        {formatLength(plan.days.length)} ・ 出発: {trip.origin.name}
        {trip.when && ` ・ ${trip.when}`}
      </p>

      <div className="mt-2 min-h-0 flex-1 overflow-y-auto">
        <ol className="space-y-1">
          {plan.days.map((_, i) => (
            <li key={i} className="flex gap-2 leading-snug">
              <span aria-hidden className="mt-1.5 h-2.5 w-2.5 flex-none rounded-full" style={{ background: dayColor(i) }} />
              <span>
                <b>{i + 1} 日目</b> {daySummary(trip, plan, i)}
              </span>
            </li>
          ))}
        </ol>

        {open && <PlanDetail plan={plan} />}
      </div>

      <div className="mt-2 flex flex-none items-center justify-between gap-2 border-t border-zinc-200 pt-2 text-xs text-zinc-600 dark:border-zinc-800 dark:text-zinc-400">
        <span>
          移動 {formatDuration(totals.minutes)} ・ {formatYen(totals.yen)}（目安）
        </span>
        <button
          type="button"
          onClick={() => setOpenId(open ? null : plan.id)}
          aria-expanded={open}
          className="rounded-full px-2 py-1 font-medium text-blue-700 hover:bg-blue-50 dark:text-blue-300 dark:hover:bg-blue-950"
        >
          {open ? "閉じる" : "詳しく"}
        </button>
      </div>
    </section>
  );
}

// プラン詳細: 日ごとの回る場所・移動の区間・泊まる場所
export function PlanDetail({ plan }: { plan: Plan }) {
  const sources = [...new Set(plan.days.flatMap((d) => d.legs.map((l) => VALUE_SOURCE_LABEL[l.source])))];
  return (
    <div className="mt-2 space-y-3 border-t border-zinc-200 pt-2 dark:border-zinc-800">
      {plan.days.map((day, i) => (
        <div key={i}>
          <h4 className="font-bold" style={{ color: dayColor(i) }}>
            {i + 1} 日目
          </h4>
          {day.spots.length > 0 && <p className="text-xs text-zinc-600 dark:text-zinc-400">回る場所: {day.spots.map((s) => s.name).join("、")}</p>}
          <ul className="mt-1 space-y-0.5">
            {day.legs.map((leg, j) => (
              <li key={j} className="flex justify-between gap-2">
                <span>
                  {leg.from} → {leg.to}（{TRANSPORT_MODE_LABEL[leg.mode]}）
                  {isStraightFallback(leg) && (
                    <span className="ml-1 text-xs text-zinc-500" title="経路が見つからなかったので、地図では直線で結んでいます">
                      線は直線
                    </span>
                  )}
                </span>
                <span className="flex-none text-zinc-600 dark:text-zinc-400">
                  {formatDuration(leg.minutes)} ・ {formatYen(leg.yen)}
                </span>
              </li>
            ))}
          </ul>
          {day.lodging && (
            <p className="mt-1">
              泊まる: {day.lodging.name}
              {day.lodging.hotel && (
                <>
                  {" "}
                  ・{" "}
                  <a href={day.lodging.hotel.url} target="_blank" rel="noreferrer" className="text-blue-700 underline dark:text-blue-300">
                    {day.lodging.hotel.name}
                  </a>
                </>
              )}
            </p>
          )}
        </div>
      ))}
      <p className="text-xs text-zinc-500">時間と費用は目安です（{sources.join("・")}）</p>
    </div>
  );
}

const BADGE = "flex-none rounded-full px-2 py-0.5 text-xs font-semibold";

const PLAN_STATUS_STYLE: Record<PlanStatus, string> = {
  draft: "bg-amber-100 text-amber-900 dark:bg-amber-900 dark:text-amber-100",
  decided: "bg-green-100 text-green-900 dark:bg-green-900 dark:text-green-100",
};

const TRIP_STATUS_STYLE: Record<TripStatus, string> = {
  planning: "bg-sky-100 text-sky-900 dark:bg-sky-900 dark:text-sky-100",
  visited: "bg-zinc-200 text-zinc-800 dark:bg-zinc-700 dark:text-zinc-100",
};

export function PlanStatusBadge({ status }: { status: PlanStatus }) {
  return <span className={`${BADGE} ${PLAN_STATUS_STYLE[status]}`}>{PLAN_STATUS_LABEL[status]}</span>;
}

export function TripStatusBadge({ status }: { status: TripStatus }) {
  return <span className={`${BADGE} ${TRIP_STATUS_STYLE[status]}`}>{TRIP_STATUS_LABEL[status]}</span>;
}
