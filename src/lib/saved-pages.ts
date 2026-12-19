import { requireUser } from "./auth";

export type SavedPage = {
  id: string;
  url: string;
  title: string;
  tags: string[];
  lat: number | null;
  lng: number | null;
  created_at: string;
  updated_at: string;
};

const COLUMNS = "id, url, title, tags, lat, lng, created_at, updated_at";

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

// 「京都, 嵐山、清水寺」のような入力をタグの配列にする
export function parseTags(input: string): string[] {
  const tags = input
    .split(/[,、，]/)
    .map((t) => t.trim())
    .filter((t) => t.length > 0);
  return [...new Set(tags)];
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
