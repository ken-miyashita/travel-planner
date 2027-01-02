// 読み上げ中に人が話し始めたかを、エコーを消したマイクの音だけで見分ける決まり。マイクも画面も知らない。
// 読み上げに重なった短い言葉は、音声認識に届いても文字にならないことがあるので、文字を待たずに気づくために使う。
//
// 長さでは見分けられない（短い「止めて」は咳より短い）ので、声の高さがあるかを見る。母音は同じ波形を
// 1 秒に 65〜400 回くり返すが、咳はくり返さず、物をたたく音はすぐ消える。

// start: 大きい音がした／voice: 人の声だった／end: 静かになった
export type VoiceActivity = "start" | "voice" | "end";

// 数字は、docs/plan-develop-echo-cancel.md の実験から決めた
export const VOICE_DB = -35; // 人の声は -30〜-15 dB、声のない読み上げ中はほとんど -45 dB より下
export const MIN_PERIODICITY = 0.6;
export const VOICED_COUNT = 5; // 声の高さがある音が、続けてこの回数測れたら人の声とみなす
export const MEASURE_STEP_MS = 25;
export const MEASURE_WINDOW_MS = 64; // 低い声でも、4 回分の波が入る長さ
// 言葉の中の短い途切れでは、静かになったとみなさない
export const QUIET_MS = 300;

const PITCH_HZ = { min: 65, max: 400 };
const PITCH_RATE = 12_000; // 声の高さを調べるには、これくらいに間引いても足りる

export type Measure = { db: number; periodicity: number };

// 音の大きさ（dBFS）と、同じ波形のくり返しの強さ（0〜1）を測る
export function measure(samples: Float32Array, sampleRate: number): Measure {
  let power = 0;
  for (const v of samples) power += v * v;
  const db = 10 * Math.log10(Math.max(power / samples.length, 1e-10));
  return { db, periodicity: db > VOICE_DB ? periodicity(samples, sampleRate) : 0 }; // 小さい音は使わないので調べない
}

function periodicity(samples: Float32Array, sampleRate: number): number {
  const step = Math.max(1, Math.round(sampleRate / PITCH_RATE));
  const rate = sampleRate / step;
  const x = new Float32Array(Math.floor(samples.length / step));
  let mean = 0;
  for (let i = 0; i < x.length; i++) {
    for (let j = 0; j < step; j++) x[i] += samples[i * step + j] / step;
    mean += x[i] / x.length;
  }
  for (let i = 0; i < x.length; i++) x[i] -= mean;

  // ずらして重ねたときに、一番よく合うところを探す
  let best = 0;
  for (let lag = Math.round(rate / PITCH_HZ.max); lag <= Math.round(rate / PITCH_HZ.min); lag++) {
    let both = 0;
    let a = 0;
    let b = 0;
    for (let i = 0; i + lag < x.length; i++) {
      both += x[i] * x[i + lag];
      a += x[i] * x[i];
      b += x[i + lag] * x[i + lag];
    }
    if (a > 0 && b > 0) best = Math.max(best, both / Math.sqrt(a * b));
  }
  return best;
}

export function createVoiceActivityDetector() {
  let active = false;
  let lastLoudAt = 0;
  let voiced = 0; // 続けて測れた回数
  let told = false;

  return {
    // 測るたびに渡す。変わったことがあれば返す
    feed({ db, periodicity }: Measure, now: number): VoiceActivity | null {
      const loud = db > VOICE_DB;
      voiced = loud && periodicity > MIN_PERIODICITY ? voiced + 1 : 0;
      if (loud) lastLoudAt = now;
      if (!active) {
        if (!loud) return null;
        active = true;
        told = false;
        return "start";
      }
      if (!told && voiced >= VOICED_COUNT) {
        told = true;
        return "voice";
      }
      if (now - lastLoudAt >= QUIET_MS) {
        active = false;
        return "end";
      }
      return null;
    },
    isActive: () => active,
    // 測るのをやめる。音の途中だったら true
    reset(): boolean {
      const wasActive = active;
      active = false;
      voiced = 0;
      return wasActive;
    },
  };
}
