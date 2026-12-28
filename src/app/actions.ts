"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { fetchPage, type PageContent } from "@/lib/fetch-page";
import { geocode } from "@/lib/geocode";
import { contentColumns, savePage } from "@/lib/save-page";
import { placePath } from "@/lib/place-path";
import { parseHttpUrl, parseTags } from "@/lib/saved-pages";

export type FormState = { error?: string; ok?: boolean };

function readFields(formData: FormData) {
  const title = String(formData.get("title") ?? "").trim();
  const url = parseHttpUrl(String(formData.get("url") ?? ""));
  const related_places = parseTags(String(formData.get("related_places") ?? ""));
  if (!url) return { error: "URL は http:// か https:// で始まる形で入れてください" } as const;
  return { title, url, related_places } as const;
}

// 保存: 中身は src/lib/save-page.ts（Chrome 拡張からの保存と共通）
export async function addSavedPage(_prev: FormState, formData: FormData): Promise<FormState> {
  const fields = readFields(formData);
  if ("error" in fields) return { error: fields.error };
  const { supabase, user } = await requireUser();

  const result = await savePage(supabase, user.id, fields);
  if (!result.ok) return { error: result.error };

  // 保存したら地図に戻る
  revalidatePath("/");
  redirect("/");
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

  // 更新したらまとめ画面に戻る（地名を直したときは、直した先の場所のまとめ）
  revalidatePath("/", "layout");
  redirect(placePath(fields.title));
}

export async function deleteSavedPage(id: string) {
  const { supabase } = await requireUser();
  const { data: page } = await supabase.from("saved_pages").select("title").eq("id", id).maybeSingle();

  const { error } = await supabase.from("saved_pages").delete().eq("id", id);
  if (error) throw new Error(`削除できませんでした: ${error.message}`);

  // 同じ場所に別のページが残っていればまとめ画面へ、なくなったら地図へ戻る
  let destination = "/";
  if (page) {
    const { count } = await supabase
      .from("saved_pages")
      .select("id", { count: "exact", head: true })
      .eq("title", page.title);
    if ((count ?? 0) > 0) destination = placePath(page.title);
  }

  revalidatePath("/", "layout");
  redirect(destination);
}

export async function signOut() {
  const { supabase } = await requireUser();
  await supabase.auth.signOut();
  redirect("/login");
}
