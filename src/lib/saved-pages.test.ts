import { describe, expect, it, vi } from "vitest";
import { parseHttpUrl, parseTags } from "./saved-pages";

// saved-pages.ts は一覧の読み出しのために auth（Next.js の cookies など）を読み込むので、モックにしておく
vi.mock("./auth", () => ({ requireUser: vi.fn() }));

describe("parseTags", () => {
  it("半角・全角のカンマと読点で区切る", () => {
    expect(parseTags("京都, 嵐山、清水寺，伏見稲荷")).toEqual(["京都", "嵐山", "清水寺", "伏見稲荷"]);
  });

  it("空の項目と重複を除く", () => {
    expect(parseTags(" 京都,,京都 、 ")).toEqual(["京都"]);
  });

  it("空の入力なら空の配列", () => {
    expect(parseTags("")).toEqual([]);
  });
});

describe("parseHttpUrl", () => {
  it("http と https の URL を受け付け、前後の空白を除く", () => {
    expect(parseHttpUrl("  https://example.com/a?b=1 ")).toBe("https://example.com/a?b=1");
    expect(parseHttpUrl("http://example.com")).toBe("http://example.com/");
  });

  it.each(["javascript:alert(1)", "data:text/html,<p>x</p>", "file:///etc/passwd", "ftp://example.com/", "not a url", ""])(
    "%s は受け付けない",
    (input) => {
      expect(parseHttpUrl(input)).toBeNull();
    },
  );
});
