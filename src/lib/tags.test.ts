import { describe, expect, it } from "vitest";
import { type AiTagChoice, alignTags, cleanAiTags, editedTags, knownTags } from "./tags";

const known = knownTags([]);
const clean = (choice: Partial<AiTagChoice>, places: string[] = []) =>
  cleanAiTags({ seasons: [], tags: [], new_tag: "", ...choice }, known, places);

describe("knownTags", () => {
  it("季節、最初の楽しみ方、使っているタグの順に、重複なしで並べる", () => {
    const tags = knownTags(["鉄道", "春", "鉄道"]);

    expect(tags.slice(0, 6)).toEqual(["春", "夏", "秋", "冬", "通年", "温泉"]);
    expect(tags.filter((t) => t === "春" || t === "鉄道")).toEqual(["春", "鉄道"]);
  });
});

describe("alignTags", () => {
  it("書き方の違うタグを今あるタグにそろえ、重複と空を除く", () => {
    expect(alignTags(["sup", " ＳＵＰ ", "", "温 泉", "鉄道"], ["SUP", "温泉"])).toEqual(["SUP", "温泉", "鉄道"]);
  });
});

describe("cleanAiTags", () => {
  it("季節と、今あるタグを付ける", () => {
    expect(clean({ seasons: ["秋", "春"], tags: ["寺社", "紅葉"] })).toEqual(["春", "秋", "寺社", "紅葉"]);
  });

  it("3 つ以上の季節は「通年」だけにする", () => {
    expect(clean({ seasons: ["春", "夏", "秋"] })).toEqual(["通年"]);
  });

  it("「通年」とほかの季節が両方あれば、ほかの季節を残す", () => {
    expect(clean({ seasons: ["通年", "春"] })).toEqual(["春"]);
  });

  it("楽しみ方は 3 個までで、一覧にないものや季節は除く", () => {
    expect(clean({ tags: ["春", "登山", "温泉", "海", "絶景", "夜景"] })).toEqual(["温泉", "海", "絶景"]);
  });

  it("新しいタグを 1 つ足せる。3 個に達していたら足さない", () => {
    expect(clean({ tags: ["海"], new_tag: "鉄道" })).toEqual(["海", "鉄道"]);
    expect(clean({ tags: ["海", "絶景", "夜景"], new_tag: "鉄道" })).toEqual(["海", "絶景", "夜景"]);
  });

  it("新しいタグが今あるタグと同じなら、今あるタグを使う", () => {
    expect(clean({ tags: ["温泉"], new_tag: "温 泉" })).toEqual(["温泉"]);
  });

  it.each([
    ["地名", "清水寺"],
    ["長すぎる言葉", "とても長くて使い回せないタグ"],
    ["記号の入った言葉", "<b>海"],
    ["季節", "冬"],
  ])("新しいタグに%sは使わない", (_, new_tag) => {
    expect(clean({ new_tag }, ["清水寺", "京都"])).toEqual([]);
  });
});

describe("editedTags", () => {
  it("並び順だけの違いなら、変わっていないので null", () => {
    expect(editedTags(["春", "海"], ["海", "春"], known)).toBeNull();
    expect(editedTags([], [], known)).toBeNull();
  });

  it("足しても減らしても、新しいタグの一覧を返す。個数は制限しない", () => {
    expect(editedTags(["春"], ["春", "夏", "秋", "温泉", "海", "花", "鉄道"], known)).toHaveLength(7);
    expect(editedTags(["春"], [], known)).toEqual([]);
  });
});
