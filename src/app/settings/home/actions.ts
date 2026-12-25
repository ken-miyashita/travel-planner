"use server";

import { revalidatePath } from "next/cache";
import { setHome } from "@/lib/home";

export type SetHomeState = { error?: string; saved?: { name: string; foundAs: string } };

// 設定画面から自宅を登録する。緯度経度は名前から求める（src/lib/home.ts）
export async function saveHome(_prev: SetHomeState, formData: FormData): Promise<SetHomeState> {
  const result = await setHome(String(formData.get("home") ?? ""));
  if (!result.ok) return { error: result.error };
  revalidatePath("/settings");
  return { saved: { name: result.home.name, foundAs: result.foundAs } };
}
