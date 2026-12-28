"use server";

import { revalidatePath } from "next/cache";
import { deleteTrip } from "@/lib/trips";

// 旅行を消す（プランも一緒に消える）。確認のダイアログは画面（trip-list.tsx）で出す
export async function deleteTripAction(tripId: string): Promise<{ error?: string }> {
  const result = await deleteTrip(tripId);
  if (!result.ok) return { error: result.error };
  revalidatePath("/trips");
  revalidatePath("/");
  return {};
}
