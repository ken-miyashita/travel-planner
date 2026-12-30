import { describe, expect, it } from "vitest";
import { availableTabs, mapBottomInset, nextSize, settleTabs, sheetHeights, snapSize, touchTab, type SheetTab } from "./map-sheet";

describe("シートのタブ", () => {
  // 画面と同じ順に、出来事のあとで settleTabs を通す
  const after = (recent: SheetTab[], hasTrip: boolean, places: number) => settleTabs(recent, availableTabs(hasTrip, places));

  it("中身がなければ、出すタブはない", () => {
    expect(availableTabs(false, 0)).toEqual([]);
    expect(after(["plan"], false, 0)).toEqual([]);
  });
  it("旅行を開いているとプランを出す", () => {
    expect(after([], true, 0)[0]).toBe("plan");
  });
  it("ピンを押すと場所に切り替わり、最後の場所を閉じるとプランに戻る", () => {
    const pressed = after(touchTab(["plan"], "places"), true, 1);
    expect(pressed[0]).toBe("places");
    expect(after(pressed, true, 0)[0]).toBe("plan");
  });
  it("AI が場所を選んでも、プランを見たまま", () => {
    expect(after(["plan"], true, 2)[0]).toBe("plan");
  });
  it("場所を見ているときに AI が旅行を作っても、場所を見たまま", () => {
    const places = after([], false, 1);
    expect(after(places, true, 1)[0]).toBe("places");
  });
  it("場所を閉じたあとに AI が場所を選んでも、勝手に場所に戻らない", () => {
    const closed = after(["places", "plan"], true, 0);
    expect(after(closed, true, 1)[0]).toBe("plan");
  });
  it("変わらなければ同じ配列を返す（描画し直しを繰り返さないため）", () => {
    const recent: SheetTab[] = ["plan", "places"];
    expect(settleTabs(recent, ["plan", "places"])).toBe(recent);
    expect(touchTab(recent, "plan")).toBe(recent);
    const none: SheetTab[] = [];
    expect(settleTabs(none, [])).toBe(none);
  });
});

describe("シートの高さ", () => {
  it("Pixel 6 の縦では、小 < 中 < 大で、中は画面の半分弱", () => {
    const h = sheetHeights(780, 1, null);
    expect(h.small).toBeLessThan(h.medium);
    expect(h.medium).toBe(351);
    expect(h.large).toBe(712);
  });
  it("中身が少なければ、中を低くする", () => {
    expect(sheetHeights(780, 2, 150).medium).toBe(28 + 45 + 150);
  });
  it("中身がとても少なければ、小と中が同じになる", () => {
    const h = sheetHeights(780, 1, 50);
    expect(h.small).toBe(h.medium);
  });
  it("横にしても順番が崩れず、地図が半分残る", () => {
    const h = sheetHeights(330, 2, 600);
    expect(h.small).toBeLessThanOrEqual(h.medium);
    expect(h.medium).toBeLessThanOrEqual(165);
    expect(h.large).toBeGreaterThan(h.medium);
  });
});

describe("つまみ", () => {
  const heights = { small: 100, medium: 350, large: 700 };
  it("離すと、一番近い大きさになる", () => {
    expect(snapSize(150, heights)).toBe("small");
    expect(snapSize(300, heights)).toBe("medium");
    expect(snapSize(600, heights)).toBe("large");
    expect(snapSize(9999, heights)).toBe("large");
  });
  it("押すと 小 → 中 → 大 → 中", () => {
    expect([nextSize("small"), nextSize("medium"), nextSize("large")]).toEqual(["medium", "large", "medium"]);
  });
});

describe("地図の下端", () => {
  const heights = { small: 100, medium: 350, large: 700 };
  it("シートの上端までにし、大では中のときのまま", () => {
    expect(mapBottomInset("small", heights, null)).toBe(100);
    expect(mapBottomInset("medium", heights, null)).toBe(350);
    expect(mapBottomInset("large", heights, null)).toBe(350);
  });
  it("つまみを下げている間は一緒に下げ、上げている間は動かさない", () => {
    expect(mapBottomInset("medium", heights, 200)).toBe(200);
    expect(mapBottomInset("medium", heights, 600)).toBe(350);
  });
});
