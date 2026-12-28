import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import { createTagTools, findPlacesByTags, type TaggedPage } from "./tag-tools";

const done = "2026-12-28T00:00:00Z";
const pages: TaggedPage[] = [
  { title: "吉野山", related_places: ["奈良"], tags: ["春", "花"], tagged_at: done },
  { title: "清水寺", related_places: ["京都"], tags: ["秋", "寺社"], tagged_at: done },
  { title: "清水寺", related_places: ["東山"], tags: ["春", "花"], tagged_at: done },
  { title: "春日大社", related_places: ["奈良"], tags: ["通年", "寺社"], tagged_at: done },
  { title: "有馬温泉", related_places: ["神戸"], tags: ["冬", "温泉"], tagged_at: done },
  { title: "函館", related_places: ["北海道"], tags: [], tagged_at: null },
];
const names = (found: { place: string }[]) => found.map((p) => p.place);

describe("findPlacesByTags", () => {
  it("季節に合う場所と「通年」の場所を分けて返す", () => {
    const result = findPlacesByTags(pages, { season: "春" });

    expect(names(result.places)).toEqual(["吉野山", "清水寺"]);
    expect(names(result.all_year_places)).toEqual(["春日大社"]);
  });

  it("同じ地名のページを 1 つにまとめ、タグと関連地名を合わせる", () => {
    const result = findPlacesByTags(pages, { season: "秋" });

    expect(result.places).toEqual([
      { place: "清水寺", tags: ["秋", "寺社", "春", "花"], related_places: ["京都", "東山"] },
    ]);
  });

  it("楽しみ方と地域でも絞る", () => {
    expect(names(findPlacesByTags(pages, { tags: ["寺社"] }).places)).toEqual(["清水寺", "春日大社"]);
    expect(names(findPlacesByTags(pages, { tags: ["寺社"], area: "奈良" }).places)).toEqual(["春日大社"]);
    expect(names(findPlacesByTags(pages, { season: "春", area: "京都 東山" }).places)).toEqual(["清水寺"]);
  });

  it("楽しみ方をいくつか指定したら、すべて付いている場所だけ", () => {
    expect(names(findPlacesByTags(pages, { tags: ["寺社", "花"] }).places)).toEqual(["清水寺"]);
  });

  it("見つからなければ、使っているタグを返す", () => {
    const result = findPlacesByTags(pages, { season: "夏", tags: ["海"] });

    expect(result).toMatchObject({ total: 0, all_year_total: 0 });
    expect(result.tags_in_use).toContain("温泉");
    expect(result.tags_in_use).not.toContain("海");
  });

  it("まだタグを付けていないページの数を返す", () => {
    expect(findPlacesByTags(pages, {}).untagged_pages).toBe(1);
  });

  it("多すぎるときは 8 か所までにし、total に全部の数を入れる", () => {
    const many = Array.from({ length: 12 }, (_, i) => ({ ...pages[0], title: `場所${i}` }));
    const result = findPlacesByTags(many, { season: "春" });

    expect(result.total).toBe(12);
    expect(result.places).toHaveLength(8);
  });
});

describe("find_places_by_tags", () => {
  function fakeSupabase() {
    const inPlaces = vi.fn(async () => ({ data: [{ place: "吉野山", summary: "桜の名所。" }], error: null }));
    const from = vi.fn((table: string) => ({
      select: () => (table === "place_summaries" ? { in: inPlaces } : { order: async () => ({ data: pages, error: null }) }),
    }));
    return { client: { from } as unknown as SupabaseClient, inPlaces, from };
  }
  const run = async (client: SupabaseClient, input: unknown) =>
    JSON.parse((await (createTagTools(client)[0].run as (i: unknown) => Promise<unknown>)(input)) as string);

  it("見つかった場所に、保存済みの要約を添える", async () => {
    const { client, inPlaces } = fakeSupabase();
    const result = await run(client, { season: "春" });

    expect(inPlaces).toHaveBeenCalledWith("place", ["吉野山", "清水寺", "春日大社"]);
    expect(result.places.map((p: { summary: string | null }) => p.summary)).toEqual(["桜の名所。", null]);
  });

  it("見つからなければ、要約は読まない", async () => {
    const { client, from } = fakeSupabase();
    await run(client, { season: "夏", tags: ["海"] });

    expect(from.mock.calls).toEqual([["saved_pages"]]);
  });
});
