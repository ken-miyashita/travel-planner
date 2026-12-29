import type { SupabaseClient } from "@supabase/supabase-js";
import { extractPlaces, isAiConfigured } from "./ai";
import { fetchPage, type PageContent } from "./fetch-page";
import { geocode } from "./geocode";

export function contentColumns(content: PageContent | null) {
  return content
    ? { page_title: content.pageTitle, page_text: content.text, image_urls: content.imageUrls }
    : {};
}

export type SaveResult = { ok: true; title: string; related_places: string[] } | { ok: false; error: string; duplicate?: true };

// ページを 1 件保存する。画面のフォームと Chrome 拡張の両方から使う。
// ページを取ってきて、地名（タイトル）や関連地名が空なら AI に決めてもらう。
// supabase は保存する本人としてログインしたクライアント（行レベルセキュリティで本人の行だけに書ける）。
export async function savePage(
  supabase: SupabaseClient,
  userId: string,
  input: { url: string; title: string; related_places: string[]; comment?: string },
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
      const extracted = await extractPlaces({ url: input.url, ...content });
      if (extracted) {
        title ||= extracted.main_place;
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
