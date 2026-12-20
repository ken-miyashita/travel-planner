import { beforeEach, describe, expect, it, vi } from "vitest";
import { isAiConfigured, summarizePlace } from "./ai";
import { requireUser } from "./auth";
import { getPlaceSummary } from "./place-summary";

vi.mock("./ai", () => ({ isAiConfigured: vi.fn(), summarizePlace: vi.fn() }));
vi.mock("./auth", () => ({ requireUser: vi.fn() }));

type Cached = { summary: string; source_key: string } | null;

// place_summaries テーブルの代わり。upsert された行を覚えておき、次の select で返す。
function fakeSupabase(initial: Cached = null) {
  let stored = initial;
  const upsert = vi.fn(async (row: { summary: string; source_key: string }) => {
    stored = { summary: row.summary, source_key: row.source_key };
    return { error: null };
  });
  const maybeSingle = vi.fn(async () => ({ data: stored, error: null }));
  const eq = vi.fn(() => ({ maybeSingle }));
  const select = vi.fn(() => ({ eq }));
  const from = vi.fn(() => ({ select, upsert }));
  return { client: { from }, from, eq, upsert };
}

function page(id: string, updatedAt: string, text: string | null = "本文") {
  return { id, url: `https://example.com/${id}`, updated_at: updatedAt, page_title: `ページ ${id}`, page_text: text };
}

let db: ReturnType<typeof fakeSupabase>;

beforeEach(() => {
  db = fakeSupabase();
  vi.mocked(requireUser).mockImplementation(async () => ({ supabase: db.client, user: { id: "user-1" } }) as never);
  vi.mocked(isAiConfigured).mockReturnValue(true);
  vi.mocked(summarizePlace).mockResolvedValue("金閣寺は京都の寺院です。");
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("getPlaceSummary", () => {
  it("本文のあるページがなければ、AI もデータベースも使わない", async () => {
    const result = await getPlaceSummary("金閣寺", [page("1", "2026-12-01", null)]);

    expect(result).toEqual({ kind: "no-content" });
    expect(requireUser).not.toHaveBeenCalled();
    expect(summarizePlace).not.toHaveBeenCalled();
  });

  it("要約がまだなければ AI で作り、保存する", async () => {
    const result = await getPlaceSummary("金閣寺", [page("1", "2026-12-01"), page("2", "2026-12-02", null)]);

    expect(result).toEqual({ kind: "ok", summary: "金閣寺は京都の寺院です。" });
    expect(db.eq).toHaveBeenCalledWith("place", "金閣寺");
    // 本文のあるページだけを AI に渡す
    expect(summarizePlace).toHaveBeenCalledWith("金閣寺", [
      { url: "https://example.com/1", pageTitle: "ページ 1", text: "本文" },
    ]);
    expect(db.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ user_id: "user-1", place: "金閣寺", summary: "金閣寺は京都の寺院です。" }),
    );
  });

  it("元のページが前回と同じなら、保存済みの要約を使い AI を呼ばない", async () => {
    const pages = [page("1", "2026-12-01"), page("2", "2026-12-02")];
    await getPlaceSummary("金閣寺", pages);
    vi.mocked(summarizePlace).mockClear();

    const result = await getPlaceSummary("金閣寺", pages);

    expect(result).toEqual({ kind: "ok", summary: "金閣寺は京都の寺院です。" });
    expect(summarizePlace).not.toHaveBeenCalled();
  });

  it("元のページが更新されていたら、要約を作り直す", async () => {
    await getPlaceSummary("金閣寺", [page("1", "2026-12-01")]);
    vi.mocked(summarizePlace).mockResolvedValue("新しい要約");

    const result = await getPlaceSummary("金閣寺", [page("1", "2026-12-05")]);

    expect(result).toEqual({ kind: "ok", summary: "新しい要約" });
    expect(summarizePlace).toHaveBeenCalledTimes(2);
  });

  it("元のページが増えていたら、要約を作り直す", async () => {
    await getPlaceSummary("金閣寺", [page("1", "2026-12-01")]);

    await getPlaceSummary("金閣寺", [page("1", "2026-12-01"), page("2", "2026-12-03")]);

    expect(summarizePlace).toHaveBeenCalledTimes(2);
  });

  it("作り直しが必要で AI が未設定なら、未設定だと返す", async () => {
    vi.mocked(isAiConfigured).mockReturnValue(false);

    const result = await getPlaceSummary("金閣寺", [page("1", "2026-12-01")]);

    expect(result).toEqual({ kind: "not-configured" });
    expect(summarizePlace).not.toHaveBeenCalled();
  });

  it("AI が要約を返さなければ、エラーを返し保存しない", async () => {
    vi.mocked(summarizePlace).mockResolvedValue(null);

    const result = await getPlaceSummary("金閣寺", [page("1", "2026-12-01")]);

    expect(result).toEqual({ kind: "error", message: "要約を作れませんでした" });
    expect(db.upsert).not.toHaveBeenCalled();
  });

  it("AI の呼び出しが失敗したら、そのメッセージを返す", async () => {
    vi.mocked(summarizePlace).mockRejectedValue(new Error("spend limit reached"));

    const result = await getPlaceSummary("金閣寺", [page("1", "2026-12-01")]);

    expect(result).toEqual({ kind: "error", message: "spend limit reached" });
  });
});
