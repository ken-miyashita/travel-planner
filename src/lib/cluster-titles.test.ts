import { describe, expect, it } from "vitest";
import { pickClusterTitles } from "./cluster-titles";

describe("pickClusterTitles", () => {
  it("3 つ以下ならすべて返す（文字コード順）", () => {
    expect(pickClusterTitles(["b", "a"])).toEqual(["a", "b"]);
  });

  it("4 つ以上なら文字コード順の先頭 3 つを選ぶ", () => {
    expect(pickClusterTitles(["d", "b", "a", "c"])).toEqual(["a", "b", "c"]);
  });

  it("入力の順序が違っても同じ結果になる", () => {
    const a = pickClusterTitles(["京都", "奈良", "大阪", "神戸"]);
    const b = pickClusterTitles(["神戸", "大阪", "奈良", "京都"]);
    expect(a).toEqual(b);
    expect(a).toHaveLength(3);
  });

  it("重複は除く", () => {
    expect(pickClusterTitles(["a", "a", "b"])).toEqual(["a", "b"]);
  });

  it("空なら空", () => {
    expect(pickClusterTitles([])).toEqual([]);
  });
});
