import type { SupabaseClient } from "@supabase/supabase-js";
import { chooseTags, extractPlaces, isAiConfigured } from "./ai";
import { fetchPage } from "./fetch-page";
import { matchKnownPlace } from "./place-names";
import { loadKnownTags } from "./tag-pages";
import { cleanAiTags } from "./tags";

export type PagePreview = {
  title: string;
  related_places: string[];
  tags: string[];
  tagOptions: string[]; // 選べるタグの一覧（今あるタグと、AI が新しく作ったタグ）
};

export type PreviewResult = ({ ok: true } & PagePreview) | { ok: false; error: string };

// 保存する前に、AI が見つける地名と付けるタグを調べて返す（保存はしない）。
// 人が内容を見て、直してから保存できるようにする。
export async function previewPage(supabase: SupabaseClient, url: string): Promise<PreviewResult> {
  if (!isAiConfigured()) return { ok: false, error: "AI が未設定です（ANTHROPIC_API_KEY）" };

  let content;
  try {
    content = await fetchPage(url);
  } catch (e) {
    return { ok: false, error: `ページを読めませんでした（${e instanceof Error ? e.message : String(e)}）` };
  }

  let knownPlaces: string[] | undefined;
  try {
    const { data, error } = await supabase.from("saved_pages").select("title").order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    const titles = [...new Set((data as { title: string }[]).map((p) => p.title))];
    knownPlaces = titles.length > 0 ? titles : undefined;
  } catch (e) {
    console.error("保存済みの地名を読めませんでした", e);
  }

  let extracted;
  try {
    extracted = await extractPlaces({ url, ...content, knownPlaces });
  } catch (e) {
    console.error("地名の抽出に失敗", e);
    return { ok: false, error: "AI が地名を見つけられませんでした。自分で入れてください" };
  }
  if (!extracted) return { ok: false, error: "ページから地名を見つけられませんでした。自分で入れてください" };

  const title = matchKnownPlace(extracted.main_place, knownPlaces ?? []);
  const related_places = extracted.places;

  // タグは失敗しても地名は返す（タグは人が選べる）
  let known: string[] = [];
  let tags: string[] = [];
  try {
    known = await loadKnownTags(supabase);
    const choice = await chooseTags(
      { url, title, relatedPlaces: related_places, pageTitle: content.pageTitle, text: content.text },
      known,
    );
    tags = choice ? cleanAiTags(choice, known, [title, ...related_places]) : [];
  } catch (e) {
    console.error("タグ付けに失敗", e);
  }
  const tagOptions = [...known];
  for (const t of tags) if (!tagOptions.includes(t)) tagOptions.push(t);
  return { ok: true, title, related_places, tags, tagOptions };
}
