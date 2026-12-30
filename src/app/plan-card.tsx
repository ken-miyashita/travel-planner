"use client";

import { useLayoutEffect, useRef, useState, useTransition, type ReactNode } from "react";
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
  type Trip,
  type TripStatus,
} from "@/lib/plan";
import { dayColor, isStraightFallback } from "@/lib/plan-route";
import { setPlanStatusAction } from "./plan-actions";
import { usePlans } from "./plans";

// プランカード: 地図画面の左の列の一番上に、開いている旅行と、地図に出しているプランを 1 枚で出す
// （docs/ui-components.md）。ポップアップ列はこの下から始まる。旅行の名前とプランの名前を両方出す。
// 「詳しく」でプラン詳細が開く。下書きや、プランがまだない旅行でも出し、右上の X で閉じる。
export function PlanCard() {
  const { openTrip, shownTrip, setPlanCardHeight } = usePlans();
  const rootRef = useRef<HTMLElement>(null);
  const visible = openTrip.kind === "draft" || shownTrip !== null;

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

  if (!visible) return null;
  return (
    // 位置と幅は、ポップアップ列（saved-pages-map.tsx の COLUMN_*）にそろえる。
    // 高さは画面の半分までに収め、あふれた分（日ごとの要約とプラン詳細）はカードの中でスクロールする。
    // メニューを開いたときはメニューが上に重なるよう、メニューより下の重なり順にする
    <section
      ref={rootRef}
      aria-label="プランカード"
      className="fixed top-16 left-4 z-10 flex max-h-[50vh] w-72 min-h-0 flex-col rounded-xl border border-zinc-400 bg-white p-3 text-sm text-zinc-900 shadow-lg dark:border-zinc-500 dark:bg-zinc-950 dark:text-zinc-100"
    >
      {shownTrip ? <TripBody trip={shownTrip} /> : <DraftBody />}
    </section>
  );
}

// 行き先が決まる前の、新しい旅行
function DraftBody() {
  return (
    <>
      <CardHeader>
        <span className="font-bold">新しい旅行</span>
      </CardHeader>
      <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">行き先はまだ決まっていません</p>
    </>
  );
}

function TripBody({ trip }: { trip: Trip }) {
  const { shownPlan: plan, plans, showPlan } = usePlans();
  const [openId, setOpenId] = useState<string | null>(null);
  const about = [`出発: ${trip.origin.name}`, trip.when].filter(Boolean).join(" ・ ");

  if (!plan) {
    return (
      <>
        <CardHeader>
          <span className="font-bold break-words">{trip.name}</span>
        </CardHeader>
        <p className="mt-0.5 flex-none text-xs text-zinc-600 dark:text-zinc-400">{about}</p>
        <div className="mt-2 min-h-0 overflow-y-auto">
          {trip.places && trip.places.length > 0 && <p>回りたい場所: {trip.places.join("、")}</p>}
          <p className="text-zinc-600 dark:text-zinc-400">プランはまだありません</p>
        </div>
      </>
    );
  }

  const open = openId === plan.id; // 別のプランに切り替えたらたたむ
  const totals = planTotals(plan);
  const tripPlans = plans.filter((p) => p.tripId === trip.id);
  return (
    <>
      <CardHeader badge={<PlanStatusBadge status={plan.status} />}>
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
      </CardHeader>
      <p className="mt-0.5 flex-none text-xs text-zinc-600 dark:text-zinc-400">
        {formatLength(plan.days.length)} ・ {about}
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

      <div className="mt-2 flex flex-none flex-wrap items-center justify-between gap-x-2 border-t border-zinc-200 pt-2 text-xs text-zinc-600 dark:border-zinc-800 dark:text-zinc-400">
        <span>
          移動 {formatDuration(totals.minutes)} ・ {formatYen(totals.yen)}（目安）
        </span>
        <button
          type="button"
          onClick={() => setOpenId(open ? null : plan.id)}
          aria-expanded={open}
          className="rounded-full px-2 py-1 font-medium text-blue-700 hover:bg-blue-50 dark:text-blue-300 dark:hover:bg-blue-950"
        >
          {open ? "たたむ" : "詳しく"}
        </button>
        <PlanStatusButton key={plan.id} plan={plan} />
      </div>
    </>
  );
}

// 「決定にする」「検討中に戻す」。AI を通さずに保存する。決定にすると、同じ旅行のほかのプランは検討中に戻る
function PlanStatusButton({ plan }: { plan: Plan }) {
  const { sample, plans, showPlan, applyEvent } = usePlans();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const next: PlanStatus = plan.status === "decided" ? "draft" : "decided";

  const change = () => {
    setError(null);
    showPlan(plan.id); // 決定したプランが変わっても、いま見ているプランを出したままにする
    if (sample) {
      const own = plans.filter((p) => p.tripId === plan.tripId);
      applyEvent({ type: "trips", trips: [], plans: own.map((p) => ({ ...p, status: p.id === plan.id ? next : "draft" })) });
      return;
    }
    startTransition(async () => {
      try {
        const result = await setPlanStatusAction(plan.id, next);
        if ("error" in result) setError(result.error);
        else applyEvent({ type: "trips", trips: [result.trip], plans: result.plans });
      } catch {
        setError("保存できませんでした。少し待ってからもう一度押してください");
      }
    });
  };

  return (
    <div className="w-full">
      <button
        type="button"
        onClick={change}
        disabled={pending}
        className="mt-1 w-full rounded-md border border-zinc-300 px-2 py-1 font-medium text-zinc-900 hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-100 dark:hover:bg-zinc-900"
      >
        {pending ? "保存中…" : next === "decided" ? "決定にする" : "検討中に戻す"}
      </button>
      {error && <p className="mt-1 text-red-600 dark:text-red-400">{error}</p>}
    </div>
  );
}

// プランカードの見出し。右上に、旅行を閉じる X を置く
function CardHeader({ children, badge }: { children: ReactNode; badge?: ReactNode }) {
  const { closeTrip } = usePlans();
  return (
    <div className="flex flex-none items-start justify-between gap-2">
      <h3 className="min-w-0 flex-1 leading-snug">{children}</h3>
      {badge}
      <button
        type="button"
        onClick={closeTrip}
        aria-label="旅行を閉じる"
        title="旅行を閉じる（保存した旅行は消えません）"
        className="-mt-1 -mr-1 flex h-7 w-7 flex-none items-center justify-center rounded-full text-zinc-500 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
      >
        <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
          <path d="M2 2l10 10M12 2L2 12" />
        </svg>
      </button>
    </div>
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
