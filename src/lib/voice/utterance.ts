// 続いている音から、1 回の話しかけを切り出す決まり。マイクも送り先も知らない。
// 声の高さがある音（voice-activity.ts）が一度もなければ、物音とみなして捨てる。

import { MAX_UTTERANCE_MS } from "../stt-format";
import { MEASURE_STEP_MS, QUIET_MS, VOICE_DB, type Measure, type VoiceActivity } from "./voice-activity";

export const END_OF_UTTERANCE_MS = 900; // これだけ黙ったら、話し終わり
const PREROLL_MS = 500; // 話し始めの小さい音を落とさないよう、少し前から入れる

const frames = (ms: number) => Math.round(ms / MEASURE_STEP_MS);

export function createUtteranceCutter() {
  let kept: Float32Array[] = []; // 待っている間は直前の音だけ、話している間は話し始めからの音
  let recording = false;
  let voiced = false;
  let quiet = 0;

  function wait() {
    recording = false;
    voiced = false;
    quiet = 0;
    kept = kept.slice(-frames(PREROLL_MS));
  }

  function take(): Float32Array[] {
    const taken = kept;
    kept = [];
    wait();
    return taken;
  }

  return {
    // MEASURE_STEP_MS ごとの音と、その測った値を渡す。話し終わったら、その音を返す
    feed(frame: Float32Array, { db }: Measure, activity: VoiceActivity | null): Float32Array[] | null {
      kept.push(frame);
      const loud = db > VOICE_DB;
      if (!recording) {
        if (!loud) {
          wait();
          return null;
        }
        recording = true;
      }
      quiet = loud ? 0 : quiet + 1;
      if (activity === "voice") voiced = true;
      if (voiced) return quiet >= frames(END_OF_UTTERANCE_MS) || kept.length >= frames(MAX_UTTERANCE_MS) ? take() : null;
      if (quiet >= frames(QUIET_MS) || kept.length >= frames(MAX_UTTERANCE_MS)) wait();
      return null;
    },
    // 人の声を録っている途中か
    isVoiced: () => voiced,
    // いまの録音を捨てる
    reset() {
      kept = [];
      wait();
    },
  };
}

// サーバーに送る形（lib/stt-format.ts）にする
export function toPcm16(parts: Float32Array[]): ArrayBuffer {
  const view = new DataView(new ArrayBuffer(parts.reduce((n, p) => n + p.length, 0) * 2));
  let at = 0;
  for (const part of parts) {
    for (const v of part) {
      view.setInt16(at, Math.round(Math.max(-1, Math.min(1, v)) * 32767), true);
      at += 2;
    }
  }
  return view.buffer as ArrayBuffer;
}
