"use client";

import { useLayoutEffect, useRef, useState } from "react";
import type { Trip } from "@/lib/plan";
import {
  DraftInfo,
  PlanDetail,
  PlanDetailToggle,
  PlanStatusButton,
  PlanSummary,
  PlanTitle,
  PlanTotals,
  UnplannedTripInfo,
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
      {shownTrip ? <TripBody trip={shownTrip} /> : <DraftInfo />}
    </section>
  );
}

function TripBody({ trip }: { trip: Trip }) {
  const { shownPlan: plan } = usePlans();
  const [openId, setOpenId] = useState<string | null>(null);
  if (!plan) return <UnplannedTripInfo trip={trip} />;

  const open = openId === plan.id; // 別のプランに切り替えたらたたむ
  return (
    <>
      <PlanTitle trip={trip} plan={plan} />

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
