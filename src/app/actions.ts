"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { fetchPage, type PageContent } from "@/lib/fetch-page";
import { geocode } from "@/lib/geocode";
import { contentColumns, savePage } from "@/lib/save-page";
import { parseHttpUrl, parseTags } from "@/lib/saved-pages";

export type FormState = { error?: string; ok?: boolean };

function readFields(formData: FormData) {
  const title = String(formData.get("title") ?? "").trim();
  const url = parseHttpUrl(String(formData.get("url") ?? ""));
  const tags = parseTags(String(formData.get("tags") ?? ""));
  if (!url) return { error: "URL は http:// か https:// で始まる形で入れてください" } as const;
  return { title, url, tags } as const;
}

// 保存: 中身は src/lib/save-page.ts（Chrome 拡張からの保存と共通）
export async function addSavedPage(_prev: FormState, formData: FormData): Promise<FormState> {
  const fields = readFields(formData);
  if ("error" in fields) return { error: fields.error };
  const { supabase, user } = await requireUser();

  const result = await savePage(supabase, user.id, fields);
  if (!result.ok) return { error: result.error };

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
  if (!fields.title) return { error: "地名（タイトル）を入れてください" };

  const { supabase } = await requireUser();

  // URL が変わったとき、またはまだページの中身を持っていないときは取り直す
  const { data: current } = await supabase
    .from("saved_pages")
    .select("url, page_text")
    .eq("id", id)
    .maybeSingle();
  let content: PageContent | null = null;
  if (!current || current.url !== fields.url || current.page_text == null) {
    content = await fetchPage(fields.url).catch(() => null);
  }

  const location = await geocode(fields.title);
  const { error } = await supabase
    .from("saved_pages")
    .update({
      ...fields,
      lat: location?.lat ?? null,
      lng: location?.lng ?? null,
      ...contentColumns(content),
      updated_at: new Date().toISOString(),
    })
    .eq("id", id);
  if (error) return { error: `更新できませんでした: ${error.message}` };

  revalidatePath("/", "layout");
  redirect("/");
}

export async function deleteSavedPage(id: string) {
  const { supabase } = await requireUser();
  const { error } = await supabase.from("saved_pages").delete().eq("id", id);
  if (error) throw new Error(`削除できませんでした: ${error.message}`);

  revalidatePath("/", "layout");
  redirect("/");
}

export async function signOut() {
  const { supabase } = await requireUser();
  await supabase.auth.signOut();
  redirect("/login");
}
