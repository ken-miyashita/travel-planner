import { describe, expect, it } from "vitest";
import { takeSentences } from "./sentences";

describe("takeSentences", () => {
  it("文の終わりまで届いた分だけを切り出し、残りは返す", () => {
    expect(takeSentences("清水寺は紅葉がきれいです。金閣寺は")).toEqual({
      sentences: ["清水寺は紅葉がきれいです。"],
      rest: "金閣寺は",
    });
  });

  it("！ ？ と改行でも区切り、続く記号はまとめる", () => {
    expect(takeSentences("いいですね！どこから回りますか？？\n次は")).toEqual({
      sentences: ["いいですね！", "どこから回りますか？？"],
      rest: "次は",
    });
  });

  it("文の終わりのあとの閉じかっこは、前の文に含める", () => {
    expect(takeSentences("「行きたい。」と保存していました")).toEqual({
      sentences: ["「行きたい。」"],
      rest: "と保存していました",
    });
  });

  it("文の終わりがなければ、何も切り出さない", () => {
    expect(takeSentences("京都で保存した場所は")).toEqual({ sentences: [], rest: "京都で保存した場所は" });
  });

  it("断片を順に足しても、同じ文に切り出せる", () => {
    let buffer = "";
    const out: string[] = [];
    for (const chunk of ["清水寺", "です。金", "閣寺も", "あります。"]) {
      const { sentences, rest } = takeSentences(buffer + chunk);
      out.push(...sentences);
      buffer = rest;
    }

    expect(out).toEqual(["清水寺です。", "金閣寺もあります。"]);
    expect(buffer).toBe("");
  });
});
