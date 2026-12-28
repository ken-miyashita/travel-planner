import type { SupabaseClient } from "@supabase/supabase-js";
import { after } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { chooseTags, isAiConfigured } from "./ai";
import { tagAfterSave, tagPageByUrl, tagUntaggedPages } from "./tag-pages";

vi.mock("next/server", () => ({ after: vi.fn() }));
vi.mock("./ai", () => ({ chooseTags: vi.fn(), isAiConfigured: vi.fn() }));

function page(id: string) {
  return { id, url: `https://a.example/${id}`, title: "清水寺", related_places: ["京都"], page_title: null, page_text: "本文" };
}

// saved_pages の偽物。select("tags") には使っているタグを、ほかの select にはまだタグのないページを返す
function fakeSupabase(untagged: ReturnType<typeof page>[], opts: { used?: string[]; updateError?: string } = {}) {
  const updates: { values: Record<string, unknown>; filters: unknown[][] }[] = [];
  const from = vi.fn(() => ({
    select: (columns: string) => {
      const data = columns === "tags" ? [{ tags: opts.used ?? [] }] : untagged;
      const query = {
        eq: () => query,
        is: () => query,
        limit: () => query,
        order: () => query,
        maybeSingle: async () => ({ data: untagged[0] ?? null, error: null }),
        then: (resolve: (v: unknown) => void) => resolve({ data, error: null }),
      };
      return query;
    },
    update: (values: Record<string, unknown>) => {
      const filters: unknown[][] = [];
      updates.push({ values, filters });
      const query = {
        eq: (...args: unknown[]) => (filters.push(["eq", ...args]), query),
        is: (...args: unknown[]) => (filters.push(["is", ...args]), query),
        then: (resolve: (v: unknown) => void) =>
          resolve({ error: opts.updateError ? { message: opts.updateError } : null }),
      };
      return query;
    },
  }));
  return { client: { from } as unknown as SupabaseClient, updates };
}

beforeEach(() => {
  vi.mocked(isAiConfigured).mockReturnValue(true);
  vi.mocked(chooseTags).mockReset().mockResolvedValue({ seasons: ["秋"], tags: ["寺社"], new_tag: "" });
  vi.mocked(after).mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("tagUntaggedPages", () => {
  it("タグと付けた日時を書き、更新日時は変えない", async () => {
    const db = fakeSupabase([page("1")]);

    expect(await tagUntaggedPages(db.client)).toEqual({ tagged: 1, failed: 0 });
    expect(db.updates[0].values).toEqual({ tags: ["秋", "寺社"], tagged_at: expect.any(String) });
  });

  it("その間に人がタグを決めたページは、上書きしない条件で書く", async () => {
    const db = fakeSupabase([page("1")]);
    await tagUntaggedPages(db.client);

    expect(db.updates[0].filters).toEqual([
      ["eq", "id", "1"],
      ["is", "tagged_at", null],
    ]);
  });

  it("使っているタグと、直前にできた新しいタグを、次のページの一覧に入れる", async () => {
    vi.mocked(chooseTags).mockResolvedValueOnce({ seasons: [], tags: [], new_tag: "鉄道" });
    const db = fakeSupabase([page("1"), page("2")], { used: ["離島"] });
    await tagUntaggedPages(db.client);

    const [first, second] = vi.mocked(chooseTags).mock.calls.map((c) => c[1]);
    expect(first).toContain("離島");
    expect(first).not.toContain("鉄道");
    expect(second).toContain("鉄道");
  });

  it("1 件失敗しても続け、失敗したページには何も書かない", async () => {
    vi.mocked(chooseTags).mockRejectedValueOnce(new Error("overloaded"));
    const db = fakeSupabase([page("1"), page("2")]);

    expect(await tagUntaggedPages(db.client)).toEqual({ tagged: 1, failed: 1 });
    expect(db.updates.map((u) => u.filters[0])).toEqual([["eq", "id", "2"]]);
  });

  it("3 件失敗したら、残りは試さない", async () => {
    vi.mocked(chooseTags).mockRejectedValue(new Error("overloaded"));
    const db = fakeSupabase(["1", "2", "3", "4", "5"].map(page));

    expect(await tagUntaggedPages(db.client)).toEqual({ tagged: 0, failed: 3 });
    expect(chooseTags).toHaveBeenCalledTimes(3);
  });

  it("AI が答えを断ったページは、タグなしで付け終わったことにする", async () => {
    vi.mocked(chooseTags).mockResolvedValue(null);
    const db = fakeSupabase([page("1")]);
    await tagUntaggedPages(db.client);

    expect(db.updates[0].values).toEqual({ tags: [], tagged_at: expect.any(String) });
  });

  it("データベースに書けなければ、失敗に数える", async () => {
    const db = fakeSupabase([page("1")], { updateError: "だめ" });

    expect(await tagUntaggedPages(db.client)).toEqual({ tagged: 0, failed: 1 });
  });
});

describe("tagPageByUrl", () => {
  it("もうタグが付いているページなら、AI を呼ばない", async () => {
    await tagPageByUrl(fakeSupabase([]).client, "https://a.example/1");

    expect(chooseTags).not.toHaveBeenCalled();
  });
});

describe("tagAfterSave", () => {
  it("返事を返したあとでタグを付ける。失敗しても例外を外に出さない", async () => {
    vi.mocked(chooseTags).mockRejectedValue(new Error("overloaded"));
    tagAfterSave(fakeSupabase([page("1")]).client, "https://a.example/1");

    expect(chooseTags).not.toHaveBeenCalled();
    await (vi.mocked(after).mock.calls[0][0] as () => Promise<void>)();
    expect(chooseTags).toHaveBeenCalledOnce();
  });

  it("AI が未設定なら何もしない", () => {
    vi.mocked(isAiConfigured).mockReturnValue(false);
    tagAfterSave(fakeSupabase([]).client, "https://a.example/1");

    expect(after).not.toHaveBeenCalled();
  });
});
