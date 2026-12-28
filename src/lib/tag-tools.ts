import type { SupabaseClient } from "@supabase/supabase-js";
import { betaZodTool } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { alignTags, knownTags, SEASON_TAGS, type SeasonTag } from "./tags";

// チャットの AI が、季節や楽しみ方のタグから場所を探すツール。保存したデータを読むだけ。
// 文字が含まれるかどうかで探す search_pages（chat-tools.ts）では「春」で「春日大社」も見つかるので、タグはこちらで探す。

export type TaggedPage = {
  title: string; // 地名（ピンと概要ページの単位）
  related_places: string[];
  tags: string[];
  tagged_at: string | null;
};

export type TagQuery = {
  season?: Exclude<SeasonTag, "通年">;
  tags?: string[]; // 楽しみ方。すべて付いている場所だけを返す
  area?: string; // 地域。空白で区切ると、すべてを含むものだけ
};

const PLACES_LIMIT = 8;
const ALL_YEAR_LIMIT = 4;

type FoundPlace = { place: string; tags: string[]; related_places: string[] };

function normalize(s: string) {
  return s.normalize("NFKC").toLowerCase();
}

// 同じ地名のページを 1 つの場所にまとめてから、タグと地域で絞る。
// 季節を指定したときは、その季節の場所と、「通年」の場所を分けて返す。
export function findPlacesByTags(pages: TaggedPage[], query: TagQuery) {
  const byTitle = new Map<string, FoundPlace>();
  for (const p of pages) {
    const found = byTitle.get(p.title);
    byTitle.set(p.title, {
      place: p.title,
      tags: [...new Set([...(found?.tags ?? []), ...p.tags])],
      related_places: [...new Set([...(found?.related_places ?? []), ...p.related_places])],
    });
  }

  const known = knownTags(pages.flatMap((p) => p.tags));
  const wanted = alignTags(query.tags ?? [], known);
  const areaWords = normalize(query.area ?? "").split(/\s+/).filter(Boolean);
  const matched = [...byTitle.values()].filter((p) => {
    const names = normalize([p.place, ...p.related_places].join("\n"));
    return wanted.every((t) => p.tags.includes(t)) && areaWords.every((w) => names.includes(w));
  });

  const { season } = query;
  const places = season ? matched.filter((p) => p.tags.includes(season)) : matched;
  const allYear = season ? matched.filter((p) => !p.tags.includes(season) && p.tags.includes("通年")) : [];
  return {
    total: places.length,
    places: places.slice(0, PLACES_LIMIT),
    all_year_total: allYear.length,
    all_year_places: allYear.slice(0, ALL_YEAR_LIMIT),
    // まだタグを付けていないページは探せていないので、AI がそう言えるように数を返す
    untagged_pages: pages.filter((p) => p.tagged_at == null).length,
    // 見つからなかったときに、別のタグで探し直せるように
    ...(places.length + allYear.length === 0
      ? { tags_in_use: [...new Set(pages.flatMap((p) => p.tags))] }
      : {}),
  };
}

async function loadTaggedPages(supabase: SupabaseClient): Promise<TaggedPage[]> {
  const { data, error } = await supabase
    .from("saved_pages")
    .select("title, related_places, tags, tagged_at")
    .order("created_at", { ascending: false });
  if (error) throw new Error(`保存したページを読めませんでした: ${error.message}`);
  return data as TaggedPage[];
}

// 勧める理由を話せるように、保存済みの要約を添える。なければその場では作らない（遅くなるので）
async function loadSummaries(supabase: SupabaseClient, places: string[]): Promise<Map<string, string>> {
  if (places.length === 0) return new Map();
  const { data, error } = await supabase.from("place_summaries").select("place, summary").in("place", places);
  if (error) throw new Error(`場所の要約を読めませんでした: ${error.message}`);
  return new Map((data as { place: string; summary: string }[]).map((s) => [s.place, s.summary]));
}

export function createTagTools(supabase: SupabaseClient) {
  return [
    betaZodTool({
      name: "find_places_by_tags",
      description:
        "ユーザーが保存した場所を、季節・楽しみ方・地域で探す。季節や楽しみ方から行き先を相談されたら、search_pages ではなく、まずこれを使う。" +
        "季節を指定すると、その季節に特に合う場所を places に、一年中楽しめる場所を all_year_places に分けて返す。" +
        "summary は保存済みの要約で、勧める理由に使う（ない場所もある）。" +
        "untagged_pages は、まだタグがなくて探せていないページの数。" +
        "使う場面の例: 「春にどこか行きたいな」「冬に温泉でゆっくりしたい」「秋の京都でおすすめは？」「ハイキングできる所ある？」。",
      inputSchema: z.object({
        season: z
          .enum(SEASON_TAGS)
          .exclude(["通年"])
          .optional()
          .describe("行きたい季節。「5 月」「桜の頃」のような言い方は、合う季節に直す"),
        tags: z
          .array(z.string())
          .optional()
          .describe(
            "楽しみ方のタグ。すべて付いている場所だけを返すので、ふつうは 1 つにする。" +
              "例: 温泉・ハイキング・紅葉・花・雪景色・海・絶景・夜景・寺社・歴史・街歩き・美術館・グルメ・体験",
          ),
        area: z.string().optional().describe("地域や地名。例: 「京都」「北海道」"),
      }),
      run: async (query) => {
        const result = findPlacesByTags(await loadTaggedPages(supabase), query);
        const found = [...result.places, ...result.all_year_places].map((p) => p.place);
        const summaries = await loadSummaries(supabase, found);
        const withSummary = (p: FoundPlace) => ({ ...p, summary: summaries.get(p.place) ?? null });
        return JSON.stringify({
          ...result,
          places: result.places.map(withSummary),
          all_year_places: result.all_year_places.map(withSummary),
        });
      },
      eager_input_streaming: true,
    }),
  ];
}
