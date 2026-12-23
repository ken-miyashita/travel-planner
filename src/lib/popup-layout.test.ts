import { describe, expect, it } from "vitest";
import {
  POPUP_FULL_HEIGHT,
  POPUP_GAP,
  POPUP_MIN_HEIGHT,
  clampScroll,
  layoutPopups,
  sortByY,
} from "./popup-layout";

describe("layoutPopups", () => {
  it("余裕があれば通常の高さで、スクロールはいらない", () => {
    const l = layoutPopups(2, 1000);
    expect(l.height).toBe(POPUP_FULL_HEIGHT);
    expect(l.maxScroll).toBe(0);
  });

  it("収まらなくなったら高さを縮めて、全部を収める", () => {
    const available = 400;
    const l = layoutPopups(4, available);
    expect(l.height).toBeLessThan(POPUP_FULL_HEIGHT);
    expect(l.height).toBeGreaterThanOrEqual(POPUP_MIN_HEIGHT);
    expect(l.contentHeight).toBeLessThanOrEqual(available);
    expect(l.maxScroll).toBe(0);
  });

  it("最小の高さでも収まらなければ、スクロールにする", () => {
    const l = layoutPopups(10, 400);
    expect(l.height).toBe(POPUP_MIN_HEIGHT);
    expect(l.contentHeight).toBe(10 * POPUP_MIN_HEIGHT + 9 * POPUP_GAP);
    expect(l.maxScroll).toBe(l.contentHeight - 400);
  });

  it("0 件なら何もいらない", () => {
    expect(layoutPopups(0, 400).maxScroll).toBe(0);
  });
});

describe("clampScroll", () => {
  it("0 から最大の間に収める", () => {
    expect(clampScroll(-5, 100)).toBe(0);
    expect(clampScroll(50, 100)).toBe(50);
    expect(clampScroll(500, 100)).toBe(100);
    expect(clampScroll(10, 0)).toBe(0);
  });
});

describe("sortByY", () => {
  it("地図の上にあるものから並べる", () => {
    const ys: Record<string, number> = { a: 300, b: 100, c: 200 };
    const sorted = sortByY([{ id: "a" }, { id: "b" }, { id: "c" }], (id) => ys[id]);
    expect(sorted.map((s) => s.id)).toEqual(["b", "c", "a"]);
  });

  it("位置が未定のものは最後にする", () => {
    const sorted = sortByY([{ id: "a" }, { id: "b" }], (id) => (id === "b" ? 10 : undefined));
    expect(sorted.map((s) => s.id)).toEqual(["b", "a"]);
  });
});
