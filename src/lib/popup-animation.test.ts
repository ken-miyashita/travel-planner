import { describe, expect, it } from "vitest";
import { easeToward, withExiting } from "./popup-animation";

describe("easeToward", () => {
  it("目標に近づく（行き過ぎない）", () => {
    const v = easeToward(0, 100, 16);
    expect(v).toBeGreaterThan(0);
    expect(v).toBeLessThan(100);
  });

  it("時間が経つほど目標に近い", () => {
    expect(easeToward(0, 100, 100)).toBeGreaterThan(easeToward(0, 100, 10));
  });

  it("差が小さければ目標に合わせる", () => {
    expect(easeToward(99.8, 100, 16)).toBe(100);
  });

  it("下がる方向にも動く", () => {
    const v = easeToward(100, 0, 16);
    expect(v).toBeLessThan(100);
    expect(v).toBeGreaterThan(0);
  });
});

describe("withExiting", () => {
  const a = { id: "a" };
  const b = { id: "b" };
  const c = { id: "c" };

  it("消えるものがなければそのまま", () => {
    expect(withExiting([a, b], [])).toEqual([
      { item: a, exiting: false },
      { item: b, exiting: false },
    ]);
  });

  it("消えるものを元の位置にはさむ", () => {
    expect(withExiting([a, c], [{ item: b, index: 1 }])).toEqual([
      { item: a, exiting: false },
      { item: b, exiting: true },
      { item: c, exiting: false },
    ]);
  });

  it("元の位置が末尾を超えていれば末尾に置く", () => {
    const rows = withExiting([a], [{ item: b, index: 5 }]);
    expect(rows.map((r) => r.item.id)).toEqual(["a", "b"]);
  });

  it("選び直されたものは消える側に入れない", () => {
    const rows = withExiting([a, b], [{ item: b, index: 1 }]);
    expect(rows).toHaveLength(2);
    expect(rows[1].exiting).toBe(false);
  });
});
