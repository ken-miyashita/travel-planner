// クラウドの音声認識。マイクを開いたままにし、話し終わるごとに録音をサーバー（/api/stt）へ送って文字にする。
// ブラウザの音声認識（browser.ts）と違い、エコーを消した音を自分で用意できるので、読み上げ中も聞き続けられる。
// 途中の文字は出ない。どの端末で使うかは recognizer.ts が決めるので、ここでは端末の種類を見ない。

import { STT_SAMPLE_RATE } from "../stt-format";
import { isCaptureSupported, openMicrophoneCapture, type Capture, type OpenCapture } from "./capture";
import type { Recognizer, RecognizerHandlers } from "./types";
import { createUtteranceCutter, toPcm16 } from "./utterance";
import { createVoiceActivityDetector, measure, MEASURE_WINDOW_MS } from "./voice-activity";

export type CloudDeps = {
  open: OpenCapture;
  transcribe: (audio: ArrayBuffer, signal: AbortSignal) => Promise<string>;
};

const WINDOW_SAMPLES = Math.round((STT_SAMPLE_RATE * MEASURE_WINDOW_MS) / 1000);
const MAX_OPEN_RETRIES = 5;
const REOPEN_MS = 1000;
const CHECK_MS = 1000;
const STALLED_MS = 3000; // 音がこれだけ届かなければ、音の処理が止まったとみなして動かし直す

export function isCloudVoiceSupported(): boolean {
  return isCaptureSupported() && typeof Audio !== "undefined";
}

export async function fetchTranscript(audio: ArrayBuffer, signal: AbortSignal): Promise<string> {
  const res = await fetch("/api/stt", { method: "POST", headers: { "content-type": "application/octet-stream" }, body: audio, signal });
  if (!res.ok) throw new Error(`声を文字にできませんでした（${res.status}）`);
  return ((await res.json()) as { text: string }).text;
}

export function createCloudRecognizer(
  handlers: RecognizerHandlers,
  deps: CloudDeps = { open: openMicrophoneCapture, transcribe: fetchTranscript },
): Recognizer {
  const detector = createVoiceActivityDetector();
  const cutter = createUtteranceCutter();
  let wanted = false;
  let generation = 0; // 開き直したり止めたりしたあとに、前のマイクから届いたものを見分ける
  let controller = new AbortController();
  let capture: Capture | null = null;
  let speaking = false;
  let openFailures = 0;
  let reopenTimer: ReturnType<typeof setTimeout> | undefined;
  let checkTimer: ReturnType<typeof setInterval> | undefined;
  let lastFrameAt = 0;
  let recent = new Float32Array(WINDOW_SAMPLES); // 音量と声の高さを測る、直近の音
  let waiting = 0; // 返事を待っている録音の数
  let results: Promise<void> = Promise.resolve(); // 返事の順番が入れ替わらないよう、話した順につなぐ
  let heard: string[] = []; // 文字になったが、まだ知らせていない分

  let hearing = false; // 最後に知らせた、聞いている途中か

  function tellHearing() {
    const now = cutter.isVoiced() || waiting > 0;
    if (now === hearing) return;
    hearing = now;
    handlers.onHearingChange?.(now);
  }

  // エコーを消せないマイクでは、読み上げの声を人の声と間違えるので、読み上げ中は聞かない
  const deaf = () => speaking && capture !== null && !capture.echoCancelled;

  function forgetSound() {
    cutter.reset();
    recent = new Float32Array(WINDOW_SAMPLES);
    if (detector.reset() && speaking) handlers.onVoice?.("end");
    tellHearing();
  }

  // 続けて話しているか、まだ返事を待っているなら、まとめて 1 つの話しかけにする
  function tellHeard() {
    if (waiting > 0 || cutter.isVoiced() || heard.length === 0) return;
    const text = heard.join("");
    heard = [];
    handlers.onFinal(text, true);
  }

  function send(parts: Float32Array[]) {
    const { signal } = controller;
    waiting++;
    const answer = deps.transcribe(toPcm16(parts), signal);
    answer.catch(() => {}); // 順番が来る前に失敗しても、下で受け取る
    results = results.then(async () => {
      try {
        const text = (await answer).trim();
        if (!signal.aborted && text) heard.push(text);
      } catch {
        if (!signal.aborted) handlers.onError("話した言葉を文字にできませんでした。もう一度話してください");
      }
      if (signal.aborted) return;
      waiting--;
      tellHeard();
      tellHearing();
    });
  }

  function onFrame(frame: Float32Array) {
    lastFrameAt = Date.now();
    if (deaf()) return;
    recent.copyWithin(0, frame.length);
    recent.set(frame, recent.length - frame.length);
    const measured = measure(recent, STT_SAMPLE_RATE);
    const activity = detector.feed(measured, lastFrameAt);
    if (activity && speaking) handlers.onVoice?.(activity);
    const wasVoiced = cutter.isVoiced();
    const utterance = cutter.feed(frame, measured, activity);
    if (utterance) send(utterance);
    else if (wasVoiced && !cutter.isVoiced()) tellHeard();
    tellHearing();
  }

  function closeCapture() {
    generation++;
    clearTimeout(reopenTimer);
    clearInterval(checkTimer);
    capture?.close();
    capture = null;
    forgetSound();
    handlers.onListeningChange(false);
  }

  function open() {
    const id = ++generation;
    const current = () => id === generation;
    deps
      .open({
        onFrame: (frame) => current() && onFrame(frame),
        onMutedChange: (muted) => {
          if (!current()) return;
          forgetSound();
          handlers.onListeningChange(!muted);
        },
        onEnded: () => {
          if (!current()) return;
          closeCapture();
          open();
        },
      })
      .then(
        (opened) => {
          if (!current()) return opened.close();
          openFailures = 0;
          capture = opened;
          lastFrameAt = Date.now();
          checkTimer = setInterval(() => {
            if (Date.now() - lastFrameAt >= STALLED_MS) opened.resume();
          }, CHECK_MS);
          handlers.onListeningChange(true);
        },
        (e: unknown) => {
          if (!current()) return;
          const name = e instanceof Error ? e.name : "";
          if (name !== "NotAllowedError" && openFailures < MAX_OPEN_RETRIES) {
            openFailures++;
            reopenTimer = setTimeout(open, REOPEN_MS);
            return;
          }
          wanted = false;
          handlers.onError(name === "NotAllowedError" ? "マイクが使えません。ブラウザの設定で、マイクを許可してください" : "マイクを開けませんでした");
        },
      );
  }

  return {
    start() {
      if (wanted) return;
      wanted = true;
      openFailures = 0;
      controller = new AbortController();
      open();
    },
    stop() {
      wanted = false;
      controller.abort();
      waiting = 0;
      heard = [];
      results = Promise.resolve();
      closeCapture();
    },
    setSpeaking(on) {
      if (on === speaking) return;
      // 読み上げ中に始まった音の知らせを、終わりで閉じる。録音は続ける
      if (!on && detector.isActive()) handlers.onVoice?.("end");
      speaking = on;
      if (on) detector.reset(); // 読み上げが始まったときにもう話していても、人の声に気づき直せるようにする
      if (deaf()) forgetSound();
    },
  };
}
