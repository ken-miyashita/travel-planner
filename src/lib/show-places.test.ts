import { describe, expect, it } from "vitest";
import type { ToolCallRecord } from "./chat-protocol";
import { placesFromSearch } from "./show-places";

const call = (name: string, result: string): ToolCallRecord => ({ id: "t1", name, input: {}, result });

describe("placesFromSearch", () => {
  it("タグ検索で見つけた場所（季節の場所と通年の場所）を返す", () => {
    const result = JSON.stringify({
      total: 1,
      places: [{ place: "別府温泉", tags: ["温泉"], summary: null }],
      all_year_places: [{ place: "草津温泉", tags: ["温泉", "通年"], summary: "湯畑。" }],
    });
    expect(placesFromSearch([call("find_places_by_tags", result)])).toEqual(["別府温泉", "草津温泉"]);
  });

  it("ページ検索は、地名（title）だけを返し、関連地名やページの題名は返さない", () => {
    const result = JSON.stringify({
      total: 2,
      pages: [
        { title: "清水寺", related_places: ["京都"], page_title: "京都の寺", url: "https://a" },
        { title: "清水寺", related_places: [], page_title: null, url: "https://b" },
      ],
    });
    expect(placesFromSearch([call("search_pages", result)])).toEqual(["清水寺"]);
  });

  it("結果が途中で切り詰められていても、読めた地名は返す", () => {
    const full = JSON.stringify({ places: [{ place: "別府温泉" }, { place: "草津温泉" }] });
    expect(placesFromSearch([call("find_places_by_tags", full.slice(0, full.length - 12))])).toEqual(["別府温泉"]);
  });

  it("最後の検索だけを使う", () => {
    const first = JSON.stringify({ places: [{ place: "吉野山" }] });
    const second = JSON.stringify({ places: [{ place: "別府温泉" }] });
    expect(placesFromSearch([call("find_places_by_tags", first), call("find_places_by_tags", second)])).toEqual(["別府温泉"]);
  });

  it("検索していない・見つからないときは空", () => {
    expect(placesFromSearch([])).toEqual([]);
    expect(placesFromSearch([call("get_place", JSON.stringify({ place: "清水寺" }))])).toEqual([]);
    expect(placesFromSearch([call("search_pages", JSON.stringify({ total: 0, pages: [] }))])).toEqual([]);
  });
});
