"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { formatLength, type Trip } from "@/lib/plan";
import {
  PlanDetail,
  PlanDetailToggle,
  PlanHeader,
  PlanStatusBadge,
  PlanStatusButton,
  PlanSummary,
  PlanSwitcher,
  PlanTotals,
} from "../plan-content";
import { usePlans } from "../plans";

// プランカード: 地図画面の左の列の一番上に、開いている旅行と、地図に出しているプランを 1 枚で出す
// （docs/ui-components.md）。ポップアップ列はこの下から始まる。旅行の名前とプランの名前を両方出す。
// 「詳しく」でプラン詳細が開く。下書きや、プランがまだない旅行でも出し、右上の X で閉じる。
// ここは枠と並べ方だけを持ち、中身の部品は plan-content.tsx にある。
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
    // 位置と幅は、ポップアップ列（popup-layer.tsx の COLUMN_*）にそろえる。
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
      <PlanHeader>
        <span className="font-bold">新しい旅行</span>
      </PlanHeader>
      <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">行き先はまだ決まっていません</p>
    </>
  );
}

function TripBody({ trip }: { trip: Trip }) {
  const { shownPlan: plan } = usePlans();
  const [openId, setOpenId] = useState<string | null>(null);
  const about = [`出発: ${trip.origin.name}`, trip.when].filter(Boolean).join(" ・ ");

  if (!plan) {
    return (
      <>
        <PlanHeader>
          <span className="font-bold break-words">{trip.name}</span>
        </PlanHeader>
        <p className="mt-0.5 flex-none text-xs text-zinc-600 dark:text-zinc-400">{about}</p>
        <div className="mt-2 min-h-0 overflow-y-auto">
          {trip.places && trip.places.length > 0 && <p>回りたい場所: {trip.places.join("、")}</p>}
          <p className="text-zinc-600 dark:text-zinc-400">プランはまだありません</p>
        </div>
      </>
    );
  }

  const open = openId === plan.id; // 別のプランに切り替えたらたたむ
  return (
    <>
      <PlanHeader badge={<PlanStatusBadge status={plan.status} />}>
        <span className="block text-xs text-zinc-600 dark:text-zinc-400">{trip.name}</span>
        <PlanSwitcher plan={plan} />
      </PlanHeader>
      <p className="mt-0.5 flex-none text-xs text-zinc-600 dark:text-zinc-400">
        {formatLength(plan.days.length)} ・ {about}
      </p>

      <div className="mt-2 min-h-0 flex-1 overflow-y-auto">
        <PlanSummary trip={trip} plan={plan} />

        {open && <PlanDetail plan={plan} />}
      </div>

      <div className="mt-2 flex flex-none flex-wrap items-center justify-between gap-x-2 border-t border-zinc-200 pt-2 text-xs text-zinc-600 dark:border-zinc-800 dark:text-zinc-400">
        <PlanTotals plan={plan} />
        <PlanDetailToggle open={open} onToggle={() => setOpenId(open ? null : plan.id)} />
        <PlanStatusButton key={plan.id} plan={plan} />
      </div>
    </>
  );
}
