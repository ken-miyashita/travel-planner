"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { fetchPage, type PageContent } from "@/lib/fetch-page";
import { geocode } from "@/lib/geocode";
import { contentColumns, savePage } from "@/lib/save-page";
import { placePath } from "@/lib/place-path";
import { parseHttpUrl, parseTags } from "@/lib/saved-pages";
import { isAiConfigured } from "@/lib/ai";
import { previewPage, type PreviewResult } from "@/lib/preview-page";
import { loadKnownTags, tagAfterSave, tagUntaggedPages } from "@/lib/tag-pages";
import { alignTags, editedTags } from "@/lib/tags";

export type FormState = { error?: string; ok?: boolean };

function readFields(formData: FormData) {
  const title = String(formData.get("title") ?? "").trim();
  const url = parseHttpUrl(String(formData.get("url") ?? ""));
  const related_places = parseTags(String(formData.get("related_places") ?? ""));
  const comment = String(formData.get("comment") ?? "").trim();
  if (!url) return { error: "URL は http:// か https:// で始まる形で入れてください" } as const;
  return { title, url, related_places, comment } as const;
}

// 保存: 中身は src/lib/save-page.ts（Chrome 拡張からの保存と共通）
export async function addSavedPage(_prev: FormState, formData: FormData): Promise<FormState> {
  const fields = readFields(formData);
  if ("error" in fields) return { error: fields.error };
  const { supabase, user } = await requireUser();

  // 登録画面で AI の結果を確かめたときは、タグも一緒に送られてくる（tags_reviewed）。なければ保存のあとで AI が付ける
  const reviewed = formData.get("tags_reviewed") === "1";
  const chosen = [...formData.getAll("tags").map(String), ...parseTags(String(formData.get("new_tags") ?? ""))];
  const tags = reviewed ? alignTags(chosen, await loadKnownTags(supabase)) : undefined;

  const result = await savePage(supabase, user.id, { ...fields, ...(tags ? { tags } : {}) });
  if (!result.ok) return { error: result.error };
  if (!tags) tagAfterSave(supabase, fields.url);

  // 保存したら地図に戻る
  revalidatePath("/");
  redirect("/");
}

// 登録画面: ページの URL が決まったら、保存する前に AI の地名とタグを調べる
export async function previewSavedPage(rawUrl: string): Promise<PreviewResult> {
  const url = parseHttpUrl(rawUrl);
  if (!url) return { ok: false, error: "URL は http:// か https:// で始まる形で入れてください" };
  const { supabase } = await requireUser();
  return previewPage(supabase, url);
}

// tagsBefore は、編集画面を開いたときのタグ
export async function updateSavedPage(
  id: string,
  tagsBefore: string[],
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

  // 選んだタグ（チェックボックス）と、新しく入力したタグ
  const chosen = [...formData.getAll("tags").map(String), ...parseTags(String(formData.get("new_tags") ?? ""))];
  const tags = editedTags(tagsBefore, chosen, await loadKnownTags(supabase));

  const location = await geocode(fields.title);
  const { error } = await supabase
    .from("saved_pages")
    .update({
      ...fields,
      lat: location?.lat ?? null,
      lng: location?.lng ?? null,
      ...contentColumns(content),
      ...(tags ? { tags, tagged_at: new Date().toISOString() } : {}),
      updated_at: new Date().toISOString(),
    })
    .eq("id", id);
  if (error) return { error: `更新できませんでした: ${error.message}` };

  // 更新したらまとめ画面に戻る（地名を直したときは、直した先の場所のまとめ）
  revalidatePath("/", "layout");
  redirect(placePath(fields.title));
}

export type TagPagesState = { error?: string };

// 一覧画面のボタン: まだタグを付けていないページに、AI が最大 10 件ずつ付ける
export async function tagSavedPages(): Promise<TagPagesState> {
  const { supabase } = await requireUser();
  if (!isAiConfigured()) return { error: "AI が未設定です（ANTHROPIC_API_KEY）" };
  try {
    const { failed } = await tagUntaggedPages(supabase);
    revalidatePath("/list");
    return failed > 0 ? { error: `${failed} 件はタグを付けられませんでした。少し待ってから、もう一度押してください` } : {};
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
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
