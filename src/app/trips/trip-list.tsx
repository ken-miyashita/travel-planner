"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { PLAN_STATUS_LABEL, formatDuration, formatLength, formatYen, planTotals, type Plan, type Trip } from "@/lib/plan";
import { PlanDetail, PlanStatusBadge, TripStatusBadge } from "../plan-content";
import { usePlans } from "../plans";
import { deleteTripAction } from "./actions";

// 旅行ごとに、プランの一覧と「削除」「検討」のボタンを出す
export function TripList({ trips, plans }: { trips: Trip[]; plans: Plan[] }) {
  return (
    <ul className="flex flex-col gap-3">
      {trips.map((trip) => (
        <TripItem key={trip.id} trip={trip} plans={plans.filter((p) => p.tripId === trip.id)} />
      ))}
    </ul>
  );
}

function TripItem({ trip, plans }: { trip: Trip; plans: Plan[] }) {
  const router = useRouter();
  const { openSavedTrip } = usePlans();
  const [openId, setOpenId] = useState<string | null>(null);
  return (
    <li className="flex flex-col gap-2 rounded-md border border-zinc-200 p-4 dark:border-zinc-800">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-lg font-medium">
            <span className="min-w-0 break-words">{trip.name}</span>
            <TripStatusBadge status={trip.status} />
          </h2>
          <p className="text-xs text-zinc-600 dark:text-zinc-400">
            出発: {trip.origin.name}
            {trip.when && ` ・ ${trip.when}`}
          </p>
        </div>
        <div className="flex flex-none gap-2">
          {/* ここで旅行を開いてから地図に戻る。地図の画面を作り直さずに済み、会話も残る。
              新しいタブで開いたときは、URL の旅行が開く */}
          <Link
            href={`/?trip=${trip.id}`}
            onNavigate={(e) => {
              e.preventDefault();
              openSavedTrip(trip, plans);
              router.push("/");
            }}
            className="button-secondary"
          >
            検討
          </Link>
          <DeleteTripButton trip={trip} />
        </div>
      </div>
      {plans.length === 0 ? (
        <p className="text-sm text-zinc-500">プランはまだありません。</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {plans.map((plan) => {
            const open = openId === plan.id;
            const totals = planTotals(plan);
            return (
              <li key={plan.id} className="rounded border border-zinc-200 p-2 text-sm dark:border-zinc-800">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <span className="font-bold">{plan.name}</span> <PlanStatusBadge status={plan.status} />
                    <p className="text-xs text-zinc-600 dark:text-zinc-400">
                      {formatLength(plan.days.length)} ・ 移動 {formatDuration(totals.minutes)} ・ {formatYen(totals.yen)}（目安）
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setOpenId(open ? null : plan.id)}
                    aria-expanded={open}
                    aria-label={`${plan.name}（${PLAN_STATUS_LABEL[plan.status]}）の詳細`}
                    className="flex-none rounded-full px-2 py-1 text-xs font-medium text-blue-700 hover:bg-blue-50 dark:text-blue-300 dark:hover:bg-blue-950"
                  >
                    {open ? "たたむ" : "詳しく"}
                  </button>
                </div>
                {open && <PlanDetail plan={plan} />}
              </li>
            );
          })}
        </ul>
      )}
    </li>
  );
}

// 削除ボタン。押すと確認のモーダルダイアログを出し、「削除する」で消す（プランも一緒に消える）
function DeleteTripButton({ trip }: { trip: Trip }) {
  const { removeTrip } = usePlans();
  const ref = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  const confirm = () => {
    setError(null);
    startTransition(async () => {
      const result = await deleteTripAction(trip.id);
      if (result.error) setError(result.error);
      else {
        removeTrip(trip.id);
        setOpen(false);
      }
    });
  };

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="button-secondary">
        削除
      </button>
      <dialog
        ref={ref}
        aria-label="旅行の削除の確認"
        onClose={() => setOpen(false)}
        className="m-auto w-full max-w-sm rounded-xl bg-background p-6 text-foreground shadow-2xl backdrop:bg-black/40"
      >
        <div className="flex flex-col gap-4">
          <p>
            旅行「{trip.name}」を削除しますか？ プランも一緒に消えます。元には戻せません。
          </p>
          {error && <p className="text-sm text-red-600">{error}</p>}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setOpen(false)} disabled={pending} className="button-secondary">
              やめる
            </button>
            <button type="button" onClick={confirm} disabled={pending} className="rounded-md bg-red-600 px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50">
              {pending ? "削除中…" : "削除する"}
            </button>
          </div>
        </div>
      </dialog>
    </>
  );
}
