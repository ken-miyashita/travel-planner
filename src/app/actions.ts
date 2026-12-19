"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { extractPlaces, isAiConfigured } from "@/lib/ai";
import { fetchPage, type PageContent } from "@/lib/fetch-page";
import { geocode } from "@/lib/geocode";
import { parseHttpUrl, parseTags } from "@/lib/saved-pages";

export type FormState = { error?: string; ok?: boolean };

function readFields(formData: FormData) {
  const title = String(formData.get("title") ?? "").trim();
  const url = parseHttpUrl(String(formData.get("url") ?? ""));
  const tags = parseTags(String(formData.get("tags") ?? ""));
  if (!url) return { error: "URL は http:// か https:// で始まる形で入れてください" } as const;
  return { title, url, tags } as const;
}

function contentColumns(content: PageContent | null) {
  return content
    ? { page_title: content.pageTitle, page_text: content.text, image_urls: content.imageUrls }
    : {};
}

// 保存: ページを取ってきて、地名（タイトル）やタグが空なら AI に決めてもらう。
export async function addSavedPage(_prev: FormState, formData: FormData): Promise<FormState> {
  const fields = readFields(formData);
  if ("error" in fields) return { error: fields.error };
  const { supabase, user } = await requireUser();

  let content: PageContent | null = null;
  let fetchError: string | null = null;
  try {
    content = await fetchPage(fields.url);
  } catch (e) {
    fetchError = e instanceof Error ? e.message : String(e);
  }

  let { title, tags } = fields;
  if ((!title || tags.length === 0) && content && isAiConfigured()) {
    try {
      const extracted = await extractPlaces({ url: fields.url, ...content });
      if (extracted) {
        title ||= extracted.main_place;
        if (tags.length === 0) tags = extracted.places;
      }
    } catch (e) {
      console.error("地名の抽出に失敗", e);
    }
  }

  if (!title) {
    const reason = fetchError
      ? `ページを読めませんでした（${fetchError}）`
      : !isAiConfigured()
        ? "AI が未設定です（ANTHROPIC_API_KEY）"
        : "ページから地名を見つけられませんでした";
    return { error: `${reason}。地名（タイトル）を入れてください` };
  }

  const location = await geocode(title);
  const { error } = await supabase.from("saved_pages").insert({
    url: fields.url,
    title,
    tags,
    lat: location?.lat ?? null,
    lng: location?.lng ?? null,
    ...contentColumns(content),
    user_id: user.id,
  });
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
