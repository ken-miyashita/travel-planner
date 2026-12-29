import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import { countPages, createChatTools, getPlaceInfo, searchPages, type ToolPage } from "./chat-tools";

const pages: ToolPage[] = [
  { title: "清水寺", related_places: ["清水寺", "京都", "紅葉"], page_title: "清水寺の紅葉 2026", url: "https://a.example/1" },
  { title: "清水寺", related_places: ["清水寺", "京都"], page_title: "清水の舞台", url: "https://a.example/2" },
  { title: "金閣寺", related_places: ["金閣寺", "京都"], page_title: "金閣寺ガイド", url: "https://a.example/3" },
  { title: "函館", related_places: ["函館", "北海道", "夜景"], page_title: null, url: "https://a.example/4" },
];

describe("searchPages", () => {
  it("地名・関連地名・ページの題名から探す", () => {
    expect(searchPages(pages, "紅葉").pages.map((p) => p.url)).toEqual(["https://a.example/1"]);
    expect(searchPages(pages, "北海道").pages.map((p) => p.title)).toEqual(["函館"]);
    expect(searchPages(pages, "舞台").pages.map((p) => p.url)).toEqual(["https://a.example/2"]);
  });

  it("空白で区切った言葉は、すべてを含むものだけ", () => {
    expect(searchPages(pages, "京都 金閣").pages.map((p) => p.title)).toEqual(["金閣寺"]);
  });

  it("全角・半角や大文字・小文字の違いを気にしない", () => {
    expect(searchPages(pages, "２０２６").total).toBe(1);
    expect(searchPages([{ ...pages[0], page_title: "Kyoto Guide" }], "kyoto").total).toBe(1);
  });

  it("多すぎるときは 20 件までにし、total に全件数を入れる", () => {
    const many = Array.from({ length: 25 }, (_, i) => ({ ...pages[0], url: `https://a.example/${i}` }));

    const result = searchPages(many, "清水寺");

    expect(result.total).toBe(25);
    expect(result.pages).toHaveLength(20);
  });
});

describe("countPages", () => {
  it("関連地名ごとに数え、多い順に並べ、その地名も添える", () => {
    const result = countPages(pages, "related_place");

    expect(result.total_pages).toBe(4);
    expect(result.groups[0]).toEqual({ name: "京都", count: 3, places: ["清水寺", "金閣寺"] });
    expect(result.groups[1]).toEqual({ name: "清水寺", count: 2, places: ["清水寺"] });
  });

  it("地名ごとに数える", () => {
    const groups = countPages(pages, "place").groups;

    // 件数が同じものどうしの並びは、地名の文字の並べ方による
    expect(groups[0]).toEqual({ name: "清水寺", count: 2 });
    expect(groups.slice(1)).toEqual(
      expect.arrayContaining([
        { name: "函館", count: 1 },
        { name: "金閣寺", count: 1 },
      ]),
    );
    expect(groups).toHaveLength(3);
  });

  it("同じページに同じ関連地名が 2 つあっても 1 と数える", () => {
    const result = countPages([{ ...pages[3], related_places: ["函館", "函館"] }], "related_place");

    expect(result.groups).toEqual([{ name: "函館", count: 1, places: ["函館"] }]);
  });
});

// 読むだけの Supabase の偽物。書き込む関数が呼ばれたら分かるようにしておく。
function fakeSupabase(opts: { pages?: ToolPage[]; summary?: string | null } = {}) {
  const writes = { insert: vi.fn(), update: vi.fn(), upsert: vi.fn(), delete: vi.fn() };
  const tables: string[] = [];
  const from = vi.fn((table: string) => {
    tables.push(table);
    const query = {
      ...writes,
      select: () => query,
      eq: () => query,
      in: async () => ({ data: [], error: null }),
      order: async () => ({ data: opts.pages ?? pages, error: null }),
      maybeSingle: async () => ({
        data: opts.summary === undefined || opts.summary === null ? null : { summary: opts.summary },
        error: null,
      }),
    };
    return query;
  });
  return { client: { from } as unknown as SupabaseClient, from, writes, tables };
}

describe("コメント", () => {
  const withComment: ToolPage[] = [{ ...pages[3], comment: "家族で冬に行きたい" }, pages[0]];

  it("コメントに書いた言葉でも探せる", () => {
    expect(searchPages(withComment, "家族").pages.map((p) => p.title)).toEqual(["函館"]);
    expect(searchPages(withComment, "家族 夜景").total).toBe(1);
    expect(searchPages(withComment, "家族 紅葉").total).toBe(0);
  });

  it("get_place はコメントがあるページにだけコメントを付ける", async () => {
    const client = { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }) }) } as unknown as SupabaseClient;
    const result = (await getPlaceInfo(client, withComment, "函館")) as { pages: { comment?: string }[] };
    expect(result.pages[0].comment).toBe("家族で冬に行きたい");
    const other = (await getPlaceInfo(client, withComment, "清水寺")) as { pages: { comment?: string }[] };
    expect("comment" in other.pages[0]).toBe(false);
  });
});

describe("getPlaceInfo", () => {
  it("地名のページ・関連地名と、保存済みの要約を返す", async () => {
    const { client } = fakeSupabase({ summary: "清水の舞台で知られる寺。" });

    expect(await getPlaceInfo(client, pages, " 清水寺 ")).toEqual({
      place: "清水寺",
      found: true,
      related_places: ["清水寺", "京都", "紅葉"],
      pages: [
        { page_title: "清水寺の紅葉 2026", url: "https://a.example/1" },
        { page_title: "清水の舞台", url: "https://a.example/2" },
      ],
      summary: "清水の舞台で知られる寺。",
    });
  });

  it("要約がなければ作らずに「まだありません」と返す", async () => {
    const { client } = fakeSupabase({ summary: null });

    const result = await getPlaceInfo(client, pages, "金閣寺");

    expect(result).toMatchObject({ found: true, summary: "要約はまだありません" });
  });

  it("その地名のページがなければ found: false で、要約も読まない", async () => {
    const { client, from } = fakeSupabase();

    const result = await getPlaceInfo(client, pages, "嵐山");

    expect(result).toMatchObject({ place: "嵐山", found: false });
    expect(from).not.toHaveBeenCalled();
  });
});

describe("createChatTools", () => {
  // ツールごとに入力の型が違うので、テストでは名前で選んで呼ぶ
  function tool(tools: ReturnType<typeof createChatTools>, name: string) {
    const t = tools.find((x) => x.name === name);
    if (!t) throw new Error(`${name} がない`);
    return { run: t.run as (input: unknown) => Promise<unknown> };
  }

  it("ツールは 4 つで、どれも読むだけ", async () => {
    const tagged = pages.map((p) => ({ ...p, tags: ["春"], tagged_at: null }));
    const { client, writes, tables } = fakeSupabase({ summary: "要約", pages: tagged });
    const tools = createChatTools(client);

    expect(tools.map((t) => t.name).sort()).toEqual(["count_pages", "find_places_by_tags", "get_place", "search_pages"]);
    await tool(tools, "search_pages").run({ query: "京都" });
    await tool(tools, "count_pages").run({ by: "related_place" });
    await tool(tools, "get_place").run({ place: "清水寺" });
    await tool(tools, "find_places_by_tags").run({ season: "春" });

    for (const fn of Object.values(writes)) expect(fn).not.toHaveBeenCalled();
    expect(new Set(tables)).toEqual(new Set(["saved_pages", "place_summaries"]));
  });

  it("ページの一覧は 1 回のリクエストで 1 度だけ読む", async () => {
    const { client, tables } = fakeSupabase();
    const tools = createChatTools(client);

    await tool(tools, "search_pages").run({ query: "京都" });
    await tool(tools, "count_pages").run({ by: "place" });

    expect(tables.filter((t) => t === "saved_pages")).toHaveLength(1);
  });

  it("結果は JSON の文字列で返す", async () => {
    const { client } = fakeSupabase();
    const tools = createChatTools(client);

    const out = await tool(tools, "search_pages").run({ query: "函館" });

    expect(JSON.parse(out as string)).toMatchObject({ total: 1, pages: [{ title: "函館" }] });
  });
});
