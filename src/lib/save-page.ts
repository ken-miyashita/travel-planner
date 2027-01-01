import type { SupabaseClient } from "@supabase/supabase-js";
import { extractPlaces, isAiConfigured } from "./ai";
import { fetchPage, type PageContent } from "./fetch-page";
import { geocode } from "./geocode";
import { matchKnownPlace } from "./place-names";

export function contentColumns(content: PageContent | null) {
  return content
    ? { page_title: content.pageTitle, page_text: content.text, image_urls: content.imageUrls }
    : {};
}

export type SaveResult = { ok: true; title: string; related_places: string[] } | { ok: false; error: string; duplicate?: true };

// すでに保存してある地名の一覧。AI に表記をそろえてもらうために使う。
// 読めなくても保存は止めない（表記をそろえられないだけなので、ないものとして進む）。
async function loadKnownPlaces(supabase: SupabaseClient): Promise<string[] | undefined> {
  try {
    const { data, error } = await supabase.from("saved_pages").select("title").order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    const titles = [...new Set((data as { title: string }[]).map((p) => p.title))];
    return titles.length > 0 ? titles : undefined;
  } catch (e) {
    console.error("保存済みの地名を読めませんでした", e);
    return undefined;
  }
}

// ページを 1 件保存する。画面のフォームと Chrome 拡張の両方から使う。
// ページを取ってきて、地名（タイトル）や関連地名が空なら AI に決めてもらう。
// supabase は保存する本人としてログインしたクライアント（行レベルセキュリティで本人の行だけに書ける）。
export async function savePage(
  supabase: SupabaseClient,
  userId: string,
  // tags を渡したとき（人が AI のタグを確かめたとき）は、そのタグで保存し、AI があとで付け直さない
  input: { url: string; title: string; related_places: string[]; comment?: string; tags?: string[] },
): Promise<SaveResult> {
  let content: PageContent | null = null;
  let fetchError: string | null = null;
  try {
    content = await fetchPage(input.url);
  } catch (e) {
    fetchError = e instanceof Error ? e.message : String(e);
  }

  let { title, related_places } = input;
  if ((!title || related_places.length === 0) && content && isAiConfigured()) {
    try {
      // 地名を人が決めているときは、AI の地名を使わないので一覧もいらない
      const knownPlaces = title ? undefined : await loadKnownPlaces(supabase);
      const extracted = await extractPlaces({ url: input.url, ...content, knownPlaces });
      if (extracted) {
        // AI は指示しても表記をそろえないことがあるので、「市」などの有無だけの違いはここで確実にそろえる
        title ||= matchKnownPlace(extracted.main_place, knownPlaces ?? []);
        if (related_places.length === 0) related_places = extracted.places;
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
    return { ok: false, error: `${reason}。地名（タイトル）を入れてください` };
  }

  const location = await geocode(title);
  const { error } = await supabase.from("saved_pages").insert({
    url: input.url,
    title,
    related_places,
    ...(input.comment ? { comment: input.comment } : {}),
    ...(input.tags ? { tags: input.tags, tagged_at: new Date().toISOString() } : {}),
    lat: location?.lat ?? null,
    lng: location?.lng ?? null,
    ...contentColumns(content),
    user_id: userId,
  });
  // 一意制約（user_id, url）に当たった = すでに取り込んである
  if (error?.code === "23505") return { ok: false, error: "すでに取り込んであります", duplicate: true };
  if (error) return { ok: false, error: `保存できませんでした: ${error.message}` };
  return { ok: true, title, related_places };
}
