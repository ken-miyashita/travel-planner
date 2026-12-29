import type { SupabaseClient } from "@supabase/supabase-js";
import { betaZodTool } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { createTagTools } from "./tag-tools";

// チャットで AI が使うツール。保存したデータを読むだけで、書き換える関数は置かない
// （docs/plan-develop-voice.md の「データは読むだけ」）。
// Supabase はログイン中の本人として読むので、行レベルセキュリティで本人のデータだけに絞られる。
// ページの本文（page_text）は長く、声のやり取りでは返答が遅くなるので渡さない。

export type ToolPage = {
  title: string; // 地名（ピンと概要ページの単位）
  related_places: string[];
  page_title: string | null;
  url: string;
  comment?: string | null; // 人が書いたコメント
};

const SEARCH_LIMIT = 20;
const COUNT_LIMIT = 30;
const PLACES_PER_RELATED_PLACE = 10;

function normalize(s: string) {
  return s.normalize("NFKC").toLowerCase();
}

// 地名・関連地名・ページの題名・コメントに、言葉がすべて入っているページを探す（空白で区切ると AND）
export function searchPages(pages: ToolPage[], query: string) {
  const words = normalize(query).split(/\s+/).filter(Boolean);
  const hits = pages.filter((p) => {
    const haystack = normalize([p.title, p.page_title ?? "", p.comment ?? "", ...p.related_places].join("\n"));
    return words.every((w) => haystack.includes(w));
  });
  return { total: hits.length, pages: hits.slice(0, SEARCH_LIMIT) };
}

// 関連地名ごと、または地名ごとにページを数える。多い順。
export function countPages(pages: ToolPage[], by: "related_place" | "place") {
  const groups = new Map<string, { count: number; places: Set<string> }>();
  for (const p of pages) {
    const keys = by === "related_place" ? p.related_places : [p.title];
    for (const key of new Set(keys)) {
      const g = groups.get(key) ?? { count: 0, places: new Set<string>() };
      g.count += 1;
      g.places.add(p.title);
      groups.set(key, g);
    }
  }
  const sorted = [...groups.entries()].sort((a, b) => b[1].count - a[1].count || a[0].localeCompare(b[0], "ja"));
  return {
    total_pages: pages.length,
    total_groups: sorted.length,
    groups: sorted.slice(0, COUNT_LIMIT).map(([name, g]) =>
      by === "related_place"
        ? { name, count: g.count, places: [...g.places].slice(0, PLACES_PER_RELATED_PLACE) }
        : { name, count: g.count },
    ),
  };
}

const PAGE_COLUMNS = "title, related_places, page_title, url, comment";

async function loadPages(supabase: SupabaseClient): Promise<ToolPage[]> {
  const { data, error } = await supabase
    .from("saved_pages")
    .select(PAGE_COLUMNS)
    .order("created_at", { ascending: false });
  if (error) throw new Error(`保存したページを読めませんでした: ${error.message}`);
  return data as ToolPage[];
}

async function loadPlaceSummary(supabase: SupabaseClient, place: string): Promise<string | null> {
  const { data, error } = await supabase.from("place_summaries").select("summary").eq("place", place).maybeSingle();
  if (error) throw new Error(`場所の要約を読めませんでした: ${error.message}`);
  return (data as { summary: string } | null)?.summary ?? null;
}

// ある地点のページと、保存済みの要約を返す。要約がなければその場で作らない（遅くなるので）。
export async function getPlaceInfo(supabase: SupabaseClient, pages: ToolPage[], place: string) {
  const name = place.trim();
  const matched = pages.filter((p) => p.title === name);
  if (matched.length === 0) {
    return {
      place: name,
      found: false,
      note: "この地名で保存したページはありません。search_pages で近い地名を探してください",
    };
  }
  const summary = await loadPlaceSummary(supabase, name);
  return {
    place: name,
    found: true,
    related_places: [...new Set(matched.flatMap((p) => p.related_places))],
    pages: matched.map((p) => ({ page_title: p.page_title, url: p.url, ...(p.comment ? { comment: p.comment } : {}) })),
    summary: summary ?? "要約はまだありません",
  };
}

// 1 回のリクエストで使うツールを作る。ページの一覧は最初に使うときに 1 度だけ読む。
export function createChatTools(supabase: SupabaseClient) {
  let pagesPromise: Promise<ToolPage[]> | null = null;
  const pages = () => (pagesPromise ??= loadPages(supabase));

  return [
    betaZodTool({
      name: "search_pages",
      description:
        "ユーザーが保存したページを、地名・関連地名・ページの題名・ユーザーが書いたコメントで探す。空白で区切った言葉は、すべてを含むページだけを返す。" +
        `結果は最大 ${SEARCH_LIMIT} 件で、total は見つかった全件数。` +
        "場所の名前や地域が出てきたら、まずこれで保存したページがあるかを調べる。季節や楽しみ方（春・温泉・夜景など）で探すときは find_places_by_tags を先に使い、見つからなければこれで探す。" +
        "使う場面の例: 「京都で保存した場所は？」「北海道に行くならどこ？」「清水寺のページ、保存してあったっけ」。",
      inputSchema: z.object({
        query: z.string().min(1).describe("探す言葉。例: 「京都」「紅葉」「京都 寺」"),
      }),
      run: async ({ query }) => JSON.stringify(searchPages(await pages(), query)),
      eager_input_streaming: true,
    }),
    betaZodTool({
      name: "count_pages",
      description:
        "ユーザーが保存したページを、関連地名ごと（by: related_place）または地名ごと（by: place）にまとめて数える。多い順に最大 " +
        `${COUNT_LIMIT} 件。関連地名には、ページに出てくる地名（都市や地域の名前も含む）が入っている。地域ごとの傾向を見たいときは by: related_place を使う。` +
        "保存したデータ全体の様子を知りたいときに使う。" +
        "使う場面の例: 「どこを一番多く保存してる？」「保存した場所をざっと教えて」「次の旅行の行き先を、保存したものから選んで」。",
      inputSchema: z.object({
        by: z.enum(["related_place", "place"]).describe("related_place: 関連地名ごと、place: 地名（地図のピン）ごと"),
      }),
      run: async ({ by }) => JSON.stringify(countPages(await pages(), by)),
      eager_input_streaming: true,
    }),
    betaZodTool({
      name: "get_place",
      description:
        "ある地名（地図のピン 1 つ）について、保存したページの一覧・関連地名・保存済みの要約を返す。" +
        "地名は保存したときの表記と完全に一致させる。分からなければ先に search_pages で探す。" +
        "1 つの場所の中身（見どころ・何が書いてあったか）を話す前に使う。地図で選んでいる地点について聞かれたときも、それぞれこれで調べる。" +
        "使う場面の例: 「清水寺ってどんな所？」「この場所の見どころは？」「この 2 か所、どっちがよさそう？」。",
      inputSchema: z.object({
        place: z.string().min(1).describe("地名。例: 「清水寺」"),
      }),
      run: async ({ place }) => JSON.stringify(await getPlaceInfo(supabase, await pages(), place)),
      eager_input_streaming: true,
    }),
    ...createTagTools(supabase), // 季節や楽しみ方のタグから探す
  ];
}
