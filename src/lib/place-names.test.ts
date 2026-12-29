import { describe, expect, it } from "vitest";
import { matchKnownPlace } from "./place-names";

describe("matchKnownPlace", () => {
  it.each([
    ["金沢市", ["清水寺", "金沢"], "金沢"],
    ["金沢", ["金沢市"], "金沢市"],
    ["京都市", ["京都"], "京都"],
    ["白川", ["白川村"], "白川村"],
  ])("「市」「町」「村」の有無だけが違えば、保存済みの表記にする（%s）", (name, known, expected) => {
    expect(matchKnownPlace(name, known)).toBe(expected);
  });

  it.each([
    ["富山市", ["富山"]], // 県と市
    ["金沢区", ["金沢"]], // 横浜市の区
    ["府中町", ["府中市"]], // 広島県と東京都
    ["金沢城", ["金沢"]],
    ["金沢市", []],
  ])("別の場所かもしれないものは、そのままにする（%s）", (name, known) => {
    expect(matchKnownPlace(name, known)).toBe(name);
  });

  it("両方の表記が保存済みなら、同じ表記のほうを使う", () => {
    expect(matchKnownPlace("金沢市", ["金沢", "金沢市"])).toBe("金沢市");
  });
});
