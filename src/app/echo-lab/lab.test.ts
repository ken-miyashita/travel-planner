import { describe, expect, it } from "vitest";
import { appHit, appVerdict, autoHit, buildReport, heardBeforeCue, isHit, latencyMs, levelParts, summarize, type Heard, type Run, type Scene } from "./lab";

function run(scene: Scene, heard: Heard[], over: Partial<Run> = {}): Run {
  return { id: "x", mode: "B", scene, cueAt: scene === 1 ? null : 5000, heard, levels: null, notes: [], override: null, ...over };
}
const h = (t: number, text: string, final = true): Heard => ({ t, text, final });

describe("判定", () => {
  it("場面 1 は、何か文字になったら誤検出", () => {
    expect(autoHit(run(1, []))).toBe(false);
    expect(autoHit(run(1, [h(3000, "金沢駅に向かい", false)]))).toBe(true);
  });

  it("場面 2 は、合図のあとに言葉がそろったときだけ認識", () => {
    expect(autoHit(run(2, [h(7000, "二日目をもう少しゆっくりにして")]))).toBe(true);
    expect(autoHit(run(2, [h(7000, "2 日目を"), h(8000, "もう少しゆっくりにして")]))).toBe(true);
    expect(autoHit(run(2, [h(7000, "もう少しゆっくりにして")]))).toBe(false);
    expect(autoHit(run(2, [h(3000, "2日目をゆっくり")]))).toBe(false);
  });

  it("場面 3 は、文字になるまでの時間も測る", () => {
    const r = run(3, [h(3000, "金沢"), h(6200, "止めて", false)]);
    expect(autoHit(r)).toBe(true);
    expect(latencyMs(r)).toBe(1200);
    expect(heardBeforeCue(r)).toBe(true);
  });

  it("人が直した判定を優先する", () => {
    expect(isHit(run(3, [h(6000, "泊めて")], { override: true }))).toBe(true);
    expect(isHit(run(1, [h(6000, "はい")], { override: false }))).toBe(false);
  });

  it("今のアプリなら捨てる・待つ聞き取りに印を付ける", () => {
    expect(appVerdict(1, h(3000, "北陸新幹線で金沢駅に向かい"))).toBe("drop");
    expect(appVerdict(1, h(3000, "ねこ", false))).toBe("wait");
    expect(appVerdict(3, h(3000, "止めて", false))).toBe(null);
    expect(appVerdict(4, h(3000, "北陸新幹線で金沢駅に向かい"))).toBe(null);
    expect(appHit(run(1, [h(3000, "北陸新幹線で金沢駅に向かい")]))).toBe(false);
  });
});

describe("集計", () => {
  it("方式と場面ごとに数える", () => {
    const runs = [run(3, [h(6000, "止めて")]), run(3, []), run(3, [h(6000, "止めて")], { mode: "A" })];
    expect(summarize(runs, "B", 3)).toEqual({ n: 2, hits: 1, appHits: 1, beforeCue: 0, latency: 1000 });
  });

  it("音の大きさを、始める前・読み上げ中・合図のあとに分ける", () => {
    const r = run(3, [], { cueAt: 200, levels: { from: -100, stepMs: 100, db: [-70, -50, -49, -30, -31] } });
    expect(levelParts(r)).toEqual({ before: [-70], reading: [-50, -49], afterCue: [-30, -31] });
  });

  it("結果を表にする", () => {
    const report = buildReport([run(1, [h(3000, "金沢駅")])], {}, "Chrome 159");
    expect(report).toContain("| 1. 黙って聞く | B | 1 | 誤検出 1 回 | 誤検出 0 回 |");
    expect(report).toContain("B-1 1 回目 ○: 金沢駅");
  });
});
