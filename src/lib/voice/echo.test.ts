import { describe, expect, it } from "vitest";
import { isLikelyEcho, isStopCommand, shouldWaitForMore } from "./echo";

const spoken = "京都では清水寺と金閣寺を保存しています。清水寺は紅葉の時期がおすすめです。";

describe("isLikelyEcho", () => {
  it("読み上げの一部をそのまま聞き取ったら、読み上げ声とみなす", () => {
    expect(isLikelyEcho("清水寺と金閣寺を保存しています", spoken)).toBe(true);
  });

  it("空白や句読点、全角・半角の違いは気にしない", () => {
    expect(isLikelyEcho("清水寺は 紅葉の時期が、おすすめ", spoken)).toBe(true);
  });

  it("少し違う字で聞き取っても、ほぼ同じなら読み上げ声とみなす", () => {
    expect(isLikelyEcho("清水寺は紅葉の時期がお勧めです", spoken)).toBe(true);
  });

  it("人の質問は、読み上げ声とみなさない", () => {
    expect(isLikelyEcho("ちょっと待って、函館はどう？", spoken)).toBe(false);
    expect(isLikelyEcho("金閣寺の行き方を教えて", spoken)).toBe(false);
  });

  it("1 文字だけのときは読み上げにそのまま含まれる場合だけ読み上げ声とみなし、空なら人の声として扱う", () => {
    expect(isLikelyEcho("寺", "お寺です")).toBe(true); // 読み上げにそのまま含まれる
    expect(isLikelyEcho("え", spoken)).toBe(false);
    expect(isLikelyEcho("", spoken)).toBe(false);
    expect(isLikelyEcho("はい", "")).toBe(false);
  });
});

describe("数字の書き方と短い聞き取り", () => {
  it("漢数字と算用数字の違いは気にしない", () => {
    expect(isLikelyEcho("二泊三日で回るプランを作りました", "2泊3日で回るプランを作りました。")).toBe(true);
    expect(isLikelyEcho("二泊", "2泊3日で回るプランを作りました。")).toBe(true);
    expect(isLikelyEcho("三万円", "予算は3万円です。")).toBe(true);
    expect(isLikelyEcho("三重", "三重に行きます。")).toBe(true);
  });

  it("読み上げ中の短い聞き取りは、続きを待つ", () => {
    const sp = "金沢旅行を作りました。";
    expect(shouldWaitForMore("かなざわ", sp)).toBe(false); // 4 文字以上は残る
    expect(shouldWaitForMore("県", "兼六園と白川郷を回ります。")).toBe(true);
    expect(shouldWaitForMore("高い", "高山で一泊します。")).toBe(true);
    expect(shouldWaitForMore("金沢の天気は？", sp)).toBe(false);
  });

  it("止めてほしい言葉は、短くてもすぐ止める", () => {
    const sp = "金沢旅行を作りました。";
    for (const w of ["止めて", "待って", "ストップ", "ちょっと"]) {
      expect(isStopCommand(w, sp)).toBe(true);
      expect(shouldWaitForMore(w, sp)).toBe(false);
    }
    expect(isStopCommand("ちょっと", "ちょっと寄り道します。")).toBe(false);
  });
});
