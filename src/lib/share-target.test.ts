import { describe, expect, it } from "vitest";
import { pathAfterLogin, readShare } from "./share-target";

describe("共有された URL", () => {
  it("共有で開いたのでなければ null", () => {
    expect(readShare({})).toBeNull();
    expect(readShare({ text: "", title: "" })).toBeNull();
  });
  it("Android のように、text に入った URL を見つける", () => {
    expect(readShare({ title: "上高地", text: "https://example.com/kamikochi?a=1&b=2#top" })).toEqual({
      url: "https://example.com/kamikochi?a=1&b=2#top",
    });
  });
  it("title にだけ入っていても見つける", () => {
    expect(readShare({ title: "上高地 https://example.com/a" })).toEqual({ url: "https://example.com/a" });
  });
  it("url があれば、それを使う", () => {
    expect(readShare({ url: "https://example.com/a", text: "https://example.com/b" })).toEqual({ url: "https://example.com/a" });
  });
  it("文が付いていても、最後の URL だけを取り出す", () => {
    expect(readShare({ text: "「https://example.com/quoted を見て」\nhttps://example.com/page" })).toEqual({ url: "https://example.com/page" });
    expect(readShare({ text: "きれいです（https://example.com/a）。" })).toEqual({ url: "https://example.com/a" });
    expect(readShare({ text: "See (https://example.com/a)." })).toEqual({ url: "https://example.com/a" });
  });
  it("日本語やかっこを含む URL を途中で切らない", () => {
    expect(readShare({ text: "https://ja.wikipedia.org/wiki/高山市_(岐阜県)" })).toEqual({
      url: "https://ja.wikipedia.org/wiki/高山市_(岐阜県)",
    });
  });
  it("URL がなければ not_found（http 以外も使わない）", () => {
    expect(readShare({ text: "上高地に行きたい" })).toBe("not_found");
    expect(readShare({ url: "javascript:alert(1)" })).toBe("not_found");
  });
});

describe("ログインしたあとに戻る場所", () => {
  it("登録画面には、共有された中身ごと戻る", () => {
    expect(pathAfterLogin("/register?text=https%3A%2F%2Fexample.com")).toBe("/register?text=https%3A%2F%2Fexample.com");
    expect(pathAfterLogin("/register")).toBe("/register");
  });
  it("ほかの場所や、よそのサイトには送らない", () => {
    for (const next of [null, "", "/settings", "//evil.example/register", "https://evil.example", "/register.evil", "/registerx?a", "/\\evil.example"]) {
      expect(pathAfterLogin(next)).toBe("/");
    }
  });
});

describe("iPad・iPhone のショートカットから開いたとき", () => {
  it("URL エンコードされた url を読める", () => {
    const shared = "https://example.com/a?x=1&y=2#top";
    const opened = new URL(`https://travel.example.com/register?url=${encodeURIComponent(shared)}`);
    expect(readShare(Object.fromEntries(opened.searchParams))).toEqual({ url: shared });
  });
});
