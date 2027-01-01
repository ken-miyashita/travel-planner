import { describe, expect, it } from "vitest";
import { createVoiceActivityDetector, measure, MEASURE_STEP_MS, MIN_PERIODICITY, type Measure } from "./voice-activity";

const RATE = 48_000;
const WINDOW = 3072; // 64 ミリ秒

function wave(at: (t: number) => number) {
  return Float32Array.from({ length: WINDOW }, (_, i) => at(i / RATE));
}
// 倍音を含む、声に似た音
const voiceLike = (hz: number, gain = 0.1) => wave((t) => gain * [1, 2, 3].reduce((sum, n) => sum + Math.sin(2 * Math.PI * hz * n * t) / n, 0));
// 毎回同じ並びの雑音
function noise(gain: number) {
  let seed = 1;
  return wave(() => {
    seed = (seed * 48271) % 2147483647;
    return gain * ((seed / 2147483647) * 2 - 1);
  });
}

describe("measure", () => {
  it("大きさを dB で返す。無音でも計算できる", () => {
    expect(measure(wave(() => 0.1), RATE).db).toBeCloseTo(-20);
    expect(measure(wave(() => 0), RATE)).toEqual({ db: -100, periodicity: 0 });
  });

  it("低い声から高い声まで、くり返しがあると分かる", () => {
    for (const hz of [75, 120, 220, 350]) expect(measure(voiceLike(hz), RATE).periodicity).toBeGreaterThan(0.9);
    expect(measure(voiceLike(120), 44_100).periodicity).toBeGreaterThan(0.9);
  });

  it("息や咳のような雑音には、くり返しがない", () => {
    const m = measure(noise(0.3), RATE);
    expect(m.db).toBeGreaterThan(-20);
    expect(m.periodicity).toBeLessThan(MIN_PERIODICITY);
  });
});

const VOICE: Measure = { db: -20, periodicity: 0.9 };
const COUGH: Measure = { db: -8, periodicity: 0.3 };
const ECHO: Measure = { db: -46, periodicity: 0.9 }; // 読み上げの消し残り
const QUIET: Measure = { db: -75, periodicity: 0 };

// [測った値, 回数] を順に渡し、起きたことを返す
function run(parts: [Measure, number][]) {
  const detector = createVoiceActivityDetector();
  let now = 0;
  return parts.flatMap(([m, count]) =>
    Array.from({ length: count }, () => detector.feed(m, (now += MEASURE_STEP_MS))).filter((e) => e !== null),
  );
}

describe("createVoiceActivityDetector", () => {
  it("読み上げの消し残りでは、何も起きない", () => {
    expect(run([[ECHO, 100]])).toEqual([]);
  });

  it("短い「止めて」でも、人の声だと分かる", () => {
    expect(run([[VOICE, 5], [QUIET, 20]])).toEqual(["start", "voice", "end"]);
  });

  it("言葉の始まりに息の音があっても分かる", () => {
    expect(run([[COUGH, 3], [VOICE, 5]])).toEqual(["start", "voice"]);
  });

  it("長い咳でも、人の声とみなさない", () => {
    expect(run([[COUGH, 40], [QUIET, 20]])).toEqual(["start", "end"]);
  });

  it("物をたたく音が続いても、人の声とみなさない", () => {
    const tap: [Measure, number][] = [[VOICE, 3], [QUIET, 5]];
    expect(run([...tap, ...tap, ...tap, [QUIET, 20]])).toEqual(["start", "end"]);
  });

  it("人の声だと知らせるのは、1 回の音につき 1 回だけ。静かになったら、また数える", () => {
    expect(run([[VOICE, 50], [QUIET, 5], [VOICE, 10], [QUIET, 20], [VOICE, 10]])).toEqual(["start", "voice", "end", "start", "voice"]);
  });

  it("途中でやめると、音の途中だったかを返し、次は初めから数える", () => {
    const detector = createVoiceActivityDetector();
    expect(detector.reset()).toBe(false);
    for (let i = 0; i < 4; i++) detector.feed(VOICE, i * MEASURE_STEP_MS);
    expect(detector.reset()).toBe(true);
    expect(detector.feed(VOICE, 1000)).toBe("start");
    expect(detector.feed(VOICE, 1025)).toBe(null);
  });
});
