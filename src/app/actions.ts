"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { geocode } from "@/lib/geocode";
import { parseHttpUrl, parseTags } from "@/lib/saved-pages";

export type FormState = { error?: string; ok?: boolean };

function readFields(formData: FormData) {
  const title = String(formData.get("title") ?? "").trim();
  const url = parseHttpUrl(String(formData.get("url") ?? ""));
  const tags = parseTags(String(formData.get("tags") ?? ""));
  if (!title) return { error: "地名（タイトル）を入れてください" } as const;
  if (!url) return { error: "URL は http:// か https:// で始まる形で入れてください" } as const;
  return { title, url, tags } as const;
}

export async function addSavedPage(_prev: FormState, formData: FormData): Promise<FormState> {
  const fields = readFields(formData);
  if ("error" in fields) return { error: fields.error };

  const { supabase, user } = await requireUser();
  const location = await geocode(fields.title);
  const { error } = await supabase
    .from("saved_pages")
    .insert({ ...fields, lat: location?.lat ?? null, lng: location?.lng ?? null, user_id: user.id });
  if (error) return { error: `保存できませんでした: ${error.message}` };

  revalidatePath("/");
  return { ok: true };
}

export async function updateSavedPage(
  id: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const fields = readFields(formData);
  if ("error" in fields) return { error: fields.error };

  const { supabase } = await requireUser();
  const location = await geocode(fields.title);
  const { error } = await supabase
    .from("saved_pages")
    .update({
      ...fields,
      lat: location?.lat ?? null,
      lng: location?.lng ?? null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id);
  if (error) return { error: `更新できませんでした: ${error.message}` };

  revalidatePath("/");
  redirect("/");
}

export async function deleteSavedPage(id: string) {
  const { supabase } = await requireUser();
  const { error } = await supabase.from("saved_pages").delete().eq("id", id);
  if (error) throw new Error(`削除できませんでした: ${error.message}`);

  revalidatePath("/");
  redirect("/");
}

export async function signOut() {
  const { supabase } = await requireUser();
  await supabase.auth.signOut();
  redirect("/login");
}
