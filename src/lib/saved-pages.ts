import { requireUser } from "./auth";

export type SavedPage = {
  id: string;
  url: string;
  title: string;
  related_places: string[]; // ページに出てくる地名
  comment: string; // 人が書いた自由なコメント。なければ空
  tags: string[]; // 季節・楽しみ方
  tagged_at: string | null; // タグを付けた日時。null ならまだ付けていない
  lat: number | null;
  lng: number | null;
  page_title: string | null;
  image_urls: string[];
  created_at: string;
  updated_at: string;
};

const COLUMNS = "id, url, title, related_places, comment, tags, tagged_at, lat, lng, page_title, image_urls, created_at, updated_at";

export async function listSavedPages(): Promise<SavedPage[]> {
  const { supabase } = await requireUser();
  const { data, error } = await supabase
    .from("saved_pages")
    .select(COLUMNS)
    .order("created_at", { ascending: false });
  if (error) throw new Error(`一覧を読めませんでした: ${error.message}`);
  return data;
}

export async function getSavedPage(id: string): Promise<SavedPage | null> {
  const { supabase } = await requireUser();
  const { data, error } = await supabase
    .from("saved_pages")
    .select(COLUMNS)
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(`読めませんでした: ${error.message}`);
  return data;
}

// 同じ地名（title）で保存したページを、本文付きで取り出す（要約用）
export async function listPagesForPlace(place: string): Promise<(SavedPage & { page_text: string | null })[]> {
  const { supabase } = await requireUser();
  const { data, error } = await supabase
    .from("saved_pages")
    .select(`${COLUMNS}, page_text`)
    .eq("title", place)
    .order("created_at", { ascending: true });
  if (error) throw new Error(`読めませんでした: ${error.message}`);
  return data;
}

// 「京都, 嵐山、清水寺」のような、区切って並べた入力を配列にする（関連地名と新しいタグの欄で使う）
export function parseTags(input: string): string[] {
  const names = input
    .split(/[,、，]/)
    .map((t) => t.trim())
    .filter((t) => t.length > 0);
  return [...new Set(names)];
}

// http / https の URL だけを受け付ける（javascript: などのリンクを防ぐ）
export function parseHttpUrl(input: string): string | null {
  try {
    const url = new URL(input.trim());
    return url.protocol === "http:" || url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}
