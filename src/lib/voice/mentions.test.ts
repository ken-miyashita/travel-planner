import { describe, expect, it } from "vitest";
import { DEFAULT_CHARS_PER_SEC, findPlaceMentions, highlightWindows, updateCharsPerSec } from "./mentions";

describe("findPlaceMentions", () => {
  it("文の中の地名を、出てくる順に見つける", () => {
    expect(findPlaceMentions("金閣寺のあとに清水寺へ行けます。", ["清水寺", "金閣寺", "函館"])).toEqual([
      { name: "金閣寺", start: 0, end: 3 },
      { name: "清水寺", start: 7, end: 10 },
    ]);
  });

  it("同じ地名が 2 回出てきたら、2 つとも見つける", () => {
    expect(findPlaceMentions("清水寺から清水寺へ", ["清水寺"]).map((m) => m.start)).toEqual([0, 5]);
  });

  it("重なるときは長い地名を優先する", () => {
    expect(findPlaceMentions("清水寺と清水の舞台", ["清水", "清水寺"])).toEqual([
      { name: "清水寺", start: 0, end: 3 },
      { name: "清水", start: 4, end: 6 },
    ]);
  });

  it("地名がなければ空。空の地名は無視する", () => {
    expect(findPlaceMentions("いいですね。", ["清水寺", ""])).toEqual([]);
  });
});

describe("highlightWindows", () => {
  it("地名を言う 0.5 秒前から、言い終えた 2 秒後までにする", () => {
    // 1 秒に 10 文字: 20 文字目から 23 文字目 → 2.0 秒から 2.3 秒に言う
    expect(highlightWindows([{ name: "清水寺", start: 20, end: 23 }], 10)).toEqual([
      { name: "清水寺", startMs: 1500, endMs: 4300 },
    ]);
  });

  it("文の頭の地名は、読み始めたときから目立たせる", () => {
    expect(highlightWindows([{ name: "金閣寺", start: 0, end: 3 }], 10)).toEqual([
      { name: "金閣寺", startMs: 0, endMs: 2300 },
    ]);
  });
});

describe("updateCharsPerSec", () => {
  it("読み終えた文から測った速さと、前の見積もりを混ぜる", () => {
    // 20 文字を 2 秒 → 10 文字/秒。前の 8 と混ぜて 9
    expect(updateCharsPerSec(8, 20, 2000)).toBe(9);
  });

  it("短すぎる文や、ありえない速さは使わない", () => {
    expect(updateCharsPerSec(DEFAULT_CHARS_PER_SEC, 3, 1000)).toBe(DEFAULT_CHARS_PER_SEC);
    expect(updateCharsPerSec(DEFAULT_CHARS_PER_SEC, 20, 100)).toBe(DEFAULT_CHARS_PER_SEC);
    expect(updateCharsPerSec(DEFAULT_CHARS_PER_SEC, 100, 1000)).toBe(DEFAULT_CHARS_PER_SEC);
  });
});
