"use server";

import { isUuid } from "@/lib/chat-protocol";
import type { Plan, PlanStatus, Trip } from "@/lib/plan";
import { getTrip, updatePlan } from "@/lib/trips";

// プランカードの「決定にする」「検討中に戻す」。AI は通さない。
// 決定にすると、同じ旅行のほかの決定したプランは検討中に戻るので、旅行を読み直して返す
export async function setPlanStatusAction(planId: string, status: PlanStatus): Promise<{ trip: Trip; plans: Plan[] } | { error: string }> {
  if (!isUuid(planId)) return { error: "プランの指定が正しくありません" };
  const result = await updatePlan(planId, { status });
  if (!result.ok) return { error: result.error };
  const loaded = await getTrip(result.value.tripId);
  return loaded ?? { error: "その旅行は見つかりませんでした" };
}
