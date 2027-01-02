import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { STT_SAMPLE_RATE } from "../stt-format";
import { FRAME_SAMPLES, type CaptureHandlers } from "./capture";
import { createCloudRecognizer } from "./cloud";
import { toPcm16 } from "./utterance";
import { MEASURE_STEP_MS } from "./voice-activity";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const flush = () => vi.advanceTimersByTimeAsync(0);

function setup({ echoCancelled = true } = {}) {
  const handlers = { onInterim: vi.fn(), onFinal: vi.fn(), onListeningChange: vi.fn(), onHearingChange: vi.fn(), onVoice: vi.fn(), onError: vi.fn() };
  const captures: { on: CaptureHandlers; close: ReturnType<typeof vi.fn>; resume: ReturnType<typeof vi.fn> }[] = [];
  const open = vi.fn(async (on: CaptureHandlers) => {
    const c = { on, close: vi.fn(), resume: vi.fn() };
    captures.push(c);
    return { echoCancelled, close: c.close, resume: c.resume };
  });
  const answers: { resolve: (text: string) => void; reject: (e: Error) => void; audio: ArrayBuffer }[] = [];
  const transcribe = vi.fn((audio: ArrayBuffer) => new Promise<string>((resolve, reject) => answers.push({ resolve, reject, audio })));
  const recognizer = createCloudRecognizer(handlers, { open, transcribe });

  let phase = 0;
  async function sound(ms: number, kind: "voice" | "noise" | "quiet") {
    for (let t = 0; t < ms; t += MEASURE_STEP_MS) {
      const frame = new Float32Array(FRAME_SAMPLES);
      for (let i = 0; i < frame.length; i++, phase++) {
        if (kind === "voice") frame[i] = 0.3 * Math.sin((2 * Math.PI * 150 * phase) / STT_SAMPLE_RATE);
        if (kind === "noise") frame[i] = 0.3 * Math.sin(phase * phase * 12.9898); // 同じ波形をくり返さない音
      }
      captures.at(-1)!.on.onFrame(frame);
      await vi.advanceTimersByTimeAsync(MEASURE_STEP_MS);
    }
  }
  return { handlers, captures, open, transcribe, answers, recognizer, sound };
}

describe("クラウドの音声認識", () => {
  it("話し終わって少し黙ったら録音を送り、文字を、話し終わりとして知らせる", async () => {
    const { recognizer, sound, transcribe, answers, handlers } = setup();
    recognizer.start();
    await flush();
    expect(handlers.onListeningChange).toHaveBeenLastCalledWith(true);
    await sound(1000, "quiet");
    await sound(1000, "voice");
    await sound(800, "quiet");
    expect(transcribe).not.toHaveBeenCalled();
    await sound(200, "quiet");
    expect(transcribe).toHaveBeenCalledTimes(1);
    // 話した 1 秒に、前の 0.5 秒と、話し終わりを待った 0.9 秒くらいが付く
    const seconds = answers[0].audio.byteLength / 2 / STT_SAMPLE_RATE;
    expect(seconds).toBeGreaterThan(2.2);
    expect(seconds).toBeLessThan(2.7);
    answers[0].resolve("金沢に行きたい");
    await flush();
    expect(handlers.onFinal.mock.calls).toEqual([["金沢に行きたい", true]]);
  });

  it("物音だけなら送らない", async () => {
    const { recognizer, sound, transcribe } = setup();
    recognizer.start();
    await flush();
    await sound(500, "noise");
    await sound(2000, "quiet");
    expect(transcribe).not.toHaveBeenCalled();
  });

  it("話し始めてから文字が届くまで、聞いている途中と知らせる。物音では知らせない", async () => {
    const { recognizer, sound, answers, handlers } = setup();
    recognizer.start();
    await flush();
    await sound(500, "noise");
    await sound(1000, "quiet");
    expect(handlers.onHearingChange).not.toHaveBeenCalled();
    await sound(500, "voice");
    expect(handlers.onHearingChange.mock.calls).toEqual([[true]]);
    await sound(2000, "quiet");
    expect(handlers.onHearingChange.mock.calls).toEqual([[true]]);
    answers[0].resolve(""); // 言葉が見つからなくても、消す
    await flush();
    expect(handlers.onHearingChange.mock.calls).toEqual([[true], [false]]);
  });

  it("聞いている途中で止めたら、聞いている途中の知らせも取り消す", async () => {
    const { recognizer, sound, handlers } = setup();
    recognizer.start();
    await flush();
    await sound(500, "voice");
    await sound(1000, "quiet");
    recognizer.stop();
    expect(handlers.onHearingChange).toHaveBeenLastCalledWith(false);
  });

  it("返事を待っている間に続きを話したら、話した順につないで 1 回で知らせる", async () => {
    const { recognizer, sound, answers, handlers } = setup();
    recognizer.start();
    await flush();
    await sound(500, "voice");
    await sound(1000, "quiet");
    await sound(500, "voice");
    answers[0].resolve("金沢と");
    await flush();
    expect(handlers.onFinal).not.toHaveBeenCalled();
    await sound(1000, "quiet");
    answers[1].resolve("白川郷");
    await flush();
    expect(handlers.onFinal.mock.calls).toEqual([["金沢と白川郷", true]]);
  });

  it("読み上げ中もマイクを開いたまま聞き、人の声に気づく", async () => {
    const { recognizer, sound, handlers, open, captures, transcribe } = setup();
    recognizer.start();
    await flush();
    await sound(500, "voice");
    await sound(1000, "quiet");
    expect(handlers.onVoice).not.toHaveBeenCalled();
    recognizer.setSpeaking(true);
    await sound(500, "voice");
    expect(handlers.onVoice.mock.calls).toEqual([["start"], ["voice"]]);
    recognizer.setSpeaking(false);
    await sound(1000, "quiet");
    expect(transcribe).toHaveBeenCalledTimes(2);
    expect(open).toHaveBeenCalledTimes(1);
    expect(captures[0].close).not.toHaveBeenCalled();
  });

  it("話している途中で読み上げが始まっても、人の声に気づく", async () => {
    const { recognizer, sound, handlers } = setup();
    recognizer.start();
    await flush();
    await sound(500, "voice");
    recognizer.setSpeaking(true);
    await sound(500, "voice");
    expect(handlers.onVoice).toHaveBeenCalledWith("voice");
  });

  it("エコーを消せないマイクなら、読み上げ中は聞かず、終わったら聞く", async () => {
    const { recognizer, sound, transcribe, handlers } = setup({ echoCancelled: false });
    recognizer.start();
    await flush();
    recognizer.setSpeaking(true);
    await sound(1000, "voice");
    await sound(1000, "quiet");
    expect(transcribe).not.toHaveBeenCalled();
    expect(handlers.onVoice).not.toHaveBeenCalled();
    recognizer.setSpeaking(false);
    await sound(500, "voice");
    await sound(1000, "quiet");
    expect(transcribe).toHaveBeenCalledTimes(1);
  });

  it("文字にできなかったら知らせ、次の話しかけは聞く", async () => {
    const { recognizer, sound, answers, handlers } = setup();
    recognizer.start();
    await flush();
    await sound(500, "voice");
    await sound(1000, "quiet");
    answers[0].reject(new Error("502"));
    await flush();
    expect(handlers.onError).toHaveBeenCalledTimes(1);
    await sound(500, "voice");
    await sound(1000, "quiet");
    answers[1].resolve("もう一度");
    await flush();
    expect(handlers.onFinal).toHaveBeenCalledWith("もう一度", true);
  });

  it("止めたら、マイクを閉じ、待っていた文字も捨てる", async () => {
    const { recognizer, sound, answers, handlers, captures } = setup();
    recognizer.start();
    await flush();
    await sound(500, "voice");
    await sound(1000, "quiet");
    recognizer.stop();
    expect(captures[0].close).toHaveBeenCalled();
    answers[0].resolve("遅れて届いた");
    await flush();
    expect(handlers.onFinal).not.toHaveBeenCalled();
  });

  it("開く前に止めたら、あとから開いたマイクも閉じる", async () => {
    const { recognizer, captures, handlers } = setup();
    recognizer.start();
    recognizer.stop();
    await flush();
    expect(captures[0].close).toHaveBeenCalled();
    expect(handlers.onListeningChange).not.toHaveBeenCalledWith(true);
  });

  it("マイクが外れたら、開き直す", async () => {
    const { recognizer, captures, open } = setup();
    recognizer.start();
    await flush();
    captures[0].on.onEnded();
    await flush();
    expect(open).toHaveBeenCalledTimes(2);
  });

  it("音が届かなくなったら、音の処理を動かし直す", async () => {
    const { recognizer, captures } = setup();
    recognizer.start();
    await vi.advanceTimersByTimeAsync(2000);
    expect(captures[0].resume).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(2000);
    expect(captures[0].resume).toHaveBeenCalled();
  });

  it("許可されなければすぐ知らせ、ほかの失敗なら何度か開き直してから知らせる", async () => {
    const denied = setup();
    denied.open.mockRejectedValue(Object.assign(new Error(), { name: "NotAllowedError" }));
    denied.recognizer.start();
    await flush();
    expect(denied.handlers.onError).toHaveBeenCalledTimes(1);

    const broken = setup();
    broken.open.mockRejectedValue(Object.assign(new Error(), { name: "NotReadableError" }));
    broken.recognizer.start();
    await vi.advanceTimersByTimeAsync(4500);
    expect(broken.handlers.onError).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1000);
    expect(broken.open).toHaveBeenCalledTimes(6);
    expect(broken.handlers.onError).toHaveBeenCalledTimes(1);
  });
});

describe("toPcm16", () => {
  it("リトルエンディアンの 16 ビットにし、はみ出した値は収める", () => {
    expect([...new Uint8Array(toPcm16([new Float32Array([0, 2]), new Float32Array([-2])]))]).toEqual([0, 0, 0xff, 0x7f, 0x01, 0x80]);
  });
});
