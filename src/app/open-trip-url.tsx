"use client";

import { useEffect } from "react";
import type { Plan, Trip } from "@/lib/plan";
import { usePlans } from "./plans";

// 開いている旅行と、地図画面の URL（?trip=旅行の id）をそろえる。画面には何も出さない。
// - アプリを読み込んだとき: URL の旅行を開く（再読み込みしても、開いたままになる）
// - そのあと: 開いている旅行に合わせて URL を書き換える（画面は作り直されない）
export function OpenTripUrl({ initial }: { initial: { trip: Trip; plans: Plan[] } | null }) {
  const { openTrip, restoreTrip, sample } = usePlans();
  const tripId = openTrip.kind === "trip" ? openTrip.tripId : null;

  useEffect(() => {
    if (sample) return; // 見本の旅行は保存したものではない
    if (restoreTrip(initial)) return; // 開いたら、もう一度ここに来る
    const url = new URL(window.location.href);
    if (url.pathname !== "/" || url.searchParams.get("trip") === tripId) return;
    if (tripId) url.searchParams.set("trip", tripId);
    else url.searchParams.delete("trip");
    window.history.replaceState(null, "", url);
  }, [initial, restoreTrip, sample, tripId]);

  return null;
}
