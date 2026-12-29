import { MAX_SELECTED_PLACES, type ToolCallRecord } from "./chat-protocol";

// AI が検索で見つけた場所を、地図でも選んだ状態（ピンが赤くなり、ポップアップが出る）にするための取り出し。
// 検索のツール（search_pages・find_places_by_tags）の結果から地名を読む。ツール自体は変えない。
// 結果は長いと途中で切り詰められている（truncateToolResult）ので、JSON として読まず、地名のところだけを拾う。

const SEARCH_TOOLS: Readonly<Record<string, string>> = {
  search_pages: "title", // { pages: [{ title, ... }] }
  find_places_by_tags: "place", // { places: [{ place, ... }], all_year_places: [{ place, ... }] }
};

// この回の最後の検索で見つかった地名（重複なし）。検索していない・見つからなければ空
export function placesFromSearch(calls: readonly ToolCallRecord[]): string[] {
  const last = calls.findLast((c) => Object.hasOwn(SEARCH_TOOLS, c.name));
  if (!last) return [];
  const key = SEARCH_TOOLS[last.name];
  const pattern = new RegExp(`"${key}":("(?:[^"\\\\]|\\\\.)*")`, "g");
  const names = new Set<string>();
  for (const m of last.result.matchAll(pattern)) {
    try {
      const name = JSON.parse(m[1]);
      if (typeof name === "string" && name.trim()) names.add(name);
    } catch {
      // 切り詰められた末尾などは読み飛ばす
    }
  }
  return [...names].slice(0, MAX_SELECTED_PLACES);
}
