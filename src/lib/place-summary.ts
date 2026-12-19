import { createHash } from "node:crypto";
import { isAiConfigured, summarizePlace } from "./ai";
import { requireUser } from "./auth";

type SourcePage = {
  id: string;
  url: string;
  updated_at: string;
  page_title: string | null;
  page_text: string | null;
};

export type PlaceSummaryResult =
  | { kind: "ok"; summary: string }
  | { kind: "no-content" }
  | { kind: "not-configured" }
  | { kind: "error"; message: string };

// 場所の要約を返す。元にしたページが前回と同じなら保存済みの要約を使い、変わっていれば AI で作り直す。
export async function getPlaceSummary(place: string, pages: SourcePage[]): Promise<PlaceSummaryResult> {
  const sources = pages.filter((p) => p.page_text);
  if (sources.length === 0) return { kind: "no-content" };

  const sourceKey = createHash("sha256")
    .update(sources.map((p) => `${p.id}:${p.updated_at}`).join(","))
    .digest("hex");

  const { supabase, user } = await requireUser();
  const { data: cached } = await supabase
    .from("place_summaries")
    .select("summary, source_key")
    .eq("place", place)
    .maybeSingle();
  if (cached && cached.source_key === sourceKey) return { kind: "ok", summary: cached.summary };

  if (!isAiConfigured()) return { kind: "not-configured" };

  try {
    const summary = await summarizePlace(
      place,
      sources.map((p) => ({ url: p.url, pageTitle: p.page_title, text: p.page_text! })),
    );
    if (!summary) return { kind: "error", message: "要約を作れませんでした" };
    await supabase
      .from("place_summaries")
      .upsert({ user_id: user.id, place, summary, source_key: sourceKey, updated_at: new Date().toISOString() });
    return { kind: "ok", summary };
  } catch (e) {
    console.error("要約に失敗", e);
    return { kind: "error", message: e instanceof Error ? e.message : String(e) };
  }
}
