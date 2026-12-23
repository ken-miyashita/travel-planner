import { describe, expect, it } from "vitest";
import { isLikelyEcho } from "./echo";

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
