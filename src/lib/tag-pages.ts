import type { SupabaseClient } from "@supabase/supabase-js";
import { after } from "next/server";
import { chooseTags, isAiConfigured } from "./ai";
import { cleanAiTags, knownTags } from "./tags";

// 保存したページに AI がタグを付ける。新しく保存したページは保存のあとに 1 件、
// 保存済みのページは一覧画面のボタンから、同じ処理でまとめて付ける。
// updated_at は変えない（変えると、場所の要約が全部作り直しになる。src/lib/place-summary.ts）。

const BATCH_SIZE = 10;
const MAX_FAILURES = 3; // AI のサービスが止まっているときに、10 件すべてを試して待たせない

const COLUMNS = "id, url, title, related_places, page_title, page_text";

type UntaggedPage = {
  id: string;
  url: string;
  title: string;
  related_places: string[];
  page_title: string | null;
  page_text: string | null;
};

// 今あるタグ（最初の一覧と、保存したページに付いているタグ）
export async function loadKnownTags(supabase: SupabaseClient): Promise<string[]> {
  const { data, error } = await supabase.from("saved_pages").select("tags").order("created_at", { ascending: true });
  if (error) throw new Error(`タグを読めませんでした: ${error.message}`);
  return knownTags((data as { tags: string[] }[]).flatMap((p) => p.tags));
}

async function tagPage(supabase: SupabaseClient, page: UntaggedPage, known: string[]): Promise<string[]> {
  const choice = await chooseTags(
    {
      url: page.url,
      title: page.title,
      relatedPlaces: page.related_places,
      pageTitle: page.page_title,
      text: page.page_text,
    },
    known,
  );
  // AI が答えを断ったページは、タグなしで「付け終わった」ことにする（何度も試さない）
  const tags = choice ? cleanAiTags(choice, known, [page.title, ...page.related_places]) : [];
  const { error } = await supabase
    .from("saved_pages")
    .update({ tags, tagged_at: new Date().toISOString() })
    .eq("id", page.id)
    .is("tagged_at", null); // その間に人がタグを決めていたら、上書きしない
  if (error) throw new Error(`タグを保存できませんでした: ${error.message}`);
  return tags;
}

// まだタグを付けていないページに、古い順に最大 10 件付ける。
// 1 件ずつ順に付け、新しくできたタグを次のページでも使う（似たタグがいくつもできないように）。
export async function tagUntaggedPages(supabase: SupabaseClient): Promise<{ tagged: number; failed: number }> {
  const { data, error } = await supabase
    .from("saved_pages")
    .select(COLUMNS)
    .is("tagged_at", null)
    .order("created_at", { ascending: true })
    .limit(BATCH_SIZE);
  if (error) throw new Error(`ページを読めませんでした: ${error.message}`);

  let known = await loadKnownTags(supabase);
  let tagged = 0;
  let failed = 0;
  for (const page of data as UntaggedPage[]) {
    try {
      const tags = await tagPage(supabase, page, known);
      known = knownTags([...known, ...tags]);
      tagged += 1;
    } catch (e) {
      console.error("タグ付けに失敗", e);
      failed += 1;
      if (failed >= MAX_FAILURES) break;
    }
  }
  return { tagged, failed };
}

// 保存したばかりのページ 1 件にタグを付ける
export async function tagPageByUrl(supabase: SupabaseClient, url: string): Promise<void> {
  const { data, error } = await supabase
    .from("saved_pages")
    .select(COLUMNS)
    .eq("url", url)
    .is("tagged_at", null)
    .maybeSingle();
  if (error) throw new Error(`ページを読めませんでした: ${error.message}`);
  if (!data) return;
  await tagPage(supabase, data as UntaggedPage, await loadKnownTags(supabase));
}

// 保存の返事を返したあとで、タグを付ける。失敗しても保存は残り、あとで一覧画面のボタンから付けられる。
export function tagAfterSave(supabase: SupabaseClient, url: string) {
  if (!isAiConfigured()) return;
  after(async () => {
    try {
      await tagPageByUrl(supabase, url);
    } catch (e) {
      console.error("タグ付けに失敗", e);
    }
  });
}
