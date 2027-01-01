// 1 回分の実験を動かす（docs/plan-develop-echo-cancel.md の段階 1）。ブラウザの中でだけ使う。
// アプリの browser.ts は変えないので、音声認識はここで直接動かす（設定と再開の決まりは browser.ts と同じ）。

import { createAudioElementPlayer, createGoogleSpeaker, fetchTtsAudio } from "@/lib/voice/google";
import { cueDelayMs, PASSAGE, SCENES, type Heard, type Mode, type Run, type Scene } from "./lab";

type RecognitionResult = { isFinal: boolean; 0: { transcript: string } };
type RecognitionLike = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: { resultIndex: number; results: ArrayLike<RecognitionResult> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  start(track?: MediaStreamTrack): void;
  stop(): void;
  abort(): void;
};

const LEVEL_STEP_MS = 100;
const QUIET_MS = 1000; // 聞き取りが始まってから、読み上げを始めるまで
const AFTER_READING_MS = 2000; // 読み終えたあとに届く文字も数える
const AFTER_CUE_MS = 7000;
const LAST_RESULT_MS = 1500; // 聞き取りを止めてから、最後の文字を待つ時間

export type Mic = { track: MediaStreamTrack; settings: string; label: string; readDb: () => number; close: () => void };

// エコーキャンセルをかけたマイクを開く。A では開かない（同時に開くと、Chrome が開くマイクの音まで変わるおそれがある）
// 許可を待っている間は終わらないので、途中でやめられるようにする
export async function openMic(mode: "B" | "C", signal: AbortSignal): Promise<Mic> {
  const echoCancellation = mode === "B" ? true : { exact: "all" };
  let stream: MediaStream;
  try {
    const opening = navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation, noiseSuppression: true, autoGainControl: true } as MediaTrackConstraints,
    });
    stream = await Promise.race([
      opening,
      new Promise<never>((_, reject) => signal.addEventListener("abort", () => reject(signal.reason), { once: true })),
    ]).catch((e) => {
      // やめたあとで開いたマイクは、すぐ閉じる
      if (signal.aborted) opening.then((late) => late.getTracks().forEach((t) => t.stop()), () => {});
      throw e;
    });
  } catch (e) {
    if (signal.aborted) throw e;
    const name = e instanceof DOMException ? e.name : "";
    if (mode === "C" && (name === "OverconstrainedError" || e instanceof TypeError)) throw new Error("この環境では、C の方式は使えません");
    throw new Error(`マイクを開けませんでした（${name || String(e)}）`);
  }
  const track = stream.getAudioTracks()[0];
  const s = track.getSettings();
  const actual = s.echoCancellation as unknown;
  if (mode === "C" ? actual !== "all" : !actual) {
    track.stop();
    throw new Error(`この環境では、${mode} の方式は使えません（echoCancellation が ${String(actual)} になる）`);
  }
  const context = new AudioContext();
  const analyser = context.createAnalyser();
  analyser.fftSize = 4096; // 約 85 ミリ秒分
  context.createMediaStreamSource(stream).connect(analyser);
  void context.resume();
  const samples = new Float32Array(analyser.fftSize);
  return {
    track,
    // 端末の名前や ID は入れない（結果を公開の文書に貼るため）
    settings: `echoCancellation=${String(actual)}, noiseSuppression=${s.noiseSuppression}, autoGainControl=${s.autoGainControl}`,
    label: track.label,
    readDb() {
      analyser.getFloatTimeDomainData(samples);
      const power = samples.reduce((sum, v) => sum + v * v, 0) / samples.length;
      return Math.round(Math.max(-100, 10 * Math.log10(power || 1e-10)));
    },
    close() {
      track.stop();
      void context.close();
    },
  };
}

function sleep(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal.aborted) return reject(signal.reason);
    const onAbort = () => {
      window.clearTimeout(id);
      reject(signal.reason);
    };
    const id = window.setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

// 毎回同じ音で比べるため、読み上げの音声は最初に一度だけ受け取る
let passageAudio: Promise<Map<string, Blob>> | null = null;
export function loadPassage() {
  passageAudio ??= Promise.all(PASSAGE.map(async (s) => [s, await fetchTtsAudio(s, new AbortController().signal)] as const)).then((v) => new Map(v));
  passageAudio.catch(() => (passageAudio = null)); // 失敗したら、次に押したときに頼み直す
  return passageAudio;
}

function listen(track: MediaStreamTrack | null, onHeard: (text: string, final: boolean) => void, onNote: (text: string) => void) {
  const w = window as unknown as Record<string, (new () => RecognitionLike) | undefined>;
  const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
  if (!Ctor) throw new Error("このブラウザは音声認識に対応していません");

  let wanted = true;
  let current: RecognitionLike | null = null;
  let timer: number | undefined;
  let onStarted = () => {};
  let onEnded = () => {};
  let reject: (e: Error) => void = () => {};
  const started = new Promise<void>((resolve) => (onStarted = resolve));
  const fatal = new Promise<never>((_, r) => (reject = r)); // 続けられないエラー
  fatal.catch(() => {});
  function fail(e: Error) {
    wanted = false;
    reject(e);
  }

  function open() {
    const r = new Ctor!();
    r.lang = "ja-JP";
    r.continuous = true;
    r.interimResults = true;
    r.onstart = () => onStarted();
    r.onresult = (e) => {
      let interim = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const text = e.results[i][0].transcript;
        if (e.results[i].isFinal) onHeard(text.trim(), true);
        else interim += text;
      }
      onHeard(interim.trim(), false);
    };
    r.onerror = (e) => {
      if (e.error === "aborted" && !wanted) return;
      if (e.error === "no-speech") return onNote("no-speech で再開");
      // ほかのエラーの回は、方式の良し悪しと関係なく文字が出ないことがあるので、数えない
      fail(new Error(`音声認識のエラー（${e.error}）。この回は数えません`));
    };
    r.onend = () => {
      current = null;
      if (track?.readyState === "ended") onNote("トラックが終わった");
      if (wanted) timer = window.setTimeout(open, 250);
      else onEnded();
    };
    current = r;
    try {
      if (track) r.start(track);
      else r.start();
    } catch (e) {
      current = null;
      fail(new Error(`音声認識を始められませんでした（${e instanceof Error ? e.message : String(e)}）`));
    }
  }
  open();

  return {
    started,
    fatal,
    // 止めて、最後の文字が届くのを待つ
    async finish() {
      wanted = false;
      window.clearTimeout(timer);
      if (!current) return;
      const ended = new Promise<void>((resolve) => (onEnded = resolve));
      current.stop();
      await Promise.race([ended, new Promise((resolve) => window.setTimeout(resolve, LAST_RESULT_MS))]);
    },
    abort() {
      wanted = false;
      window.clearTimeout(timer);
      if (current) {
        current.onresult = null;
        current.abort();
      }
    },
  };
}

export type TrialHooks = { onPhase: (phase: "prepare" | "listen" | "cue") => void; onHeard: (heard: Heard[]) => void };

export async function runTrial(mode: Mode, scene: Scene, index: number, mic: Mic | null, signal: AbortSignal, hooks: TrialHooks): Promise<Run> {
  hooks.onPhase("prepare");
  const { reading, phrase } = SCENES[scene];
  const audio = reading ? await loadPassage() : null;
  signal.throwIfAborted();

  const startedAt = performance.now();
  let zero = startedAt; // 読み上げを始めた時刻。始まったら入れ直す
  const heard: (Heard & { at: number })[] = [];
  const notes: string[] = [];
  const db: number[] = [];
  let levelFrom = 0;
  let levelTimer: number | undefined;
  let cueAt: number | null = null;

  const listener = listen(
    mic?.track ?? null,
    (text, final) => {
      if (!text) return;
      const last = heard.at(-1);
      if (last && last.text === text && last.final === final) return;
      const at = performance.now();
      heard.push({ at, t: Math.round(at - zero), text, final });
      hooks.onHeard(heard.map(({ t, text, final }) => ({ t, text, final })));
    },
    (note) => notes.push(note),
  );
  const speaker = createGoogleSpeaker({
    fetchAudio: async (text) => audio!.get(text)!,
    createPlayer: createAudioElementPlayer,
    onError: () => failReading(new Error("読み上げの音声を鳴らせませんでした。この回は数えません")),
  });
  let failReading: (e: Error) => void = () => {};
  const readingFailed = new Promise<never>((_, reject) => (failReading = reject));
  readingFailed.catch(() => {});

  const steps = async () => {
    await Promise.race([
      listener.started,
      sleep(5000, signal).then(() => {
        throw new Error("音声認識が 5 秒たっても始まりません");
      }),
    ]);
    if (mic) {
      levelFrom = performance.now();
      levelTimer = window.setInterval(() => db.push(mic.readDb()), LEVEL_STEP_MS);
    }
    await sleep(QUIET_MS, signal);

    let finished: Promise<void> = Promise.resolve();
    if (reading) {
      let onStart = () => {};
      let onEnd = () => {};
      const started = new Promise<void>((resolve) => (onStart = resolve));
      finished = new Promise<void>((resolve) => (onEnd = resolve));
      PASSAGE.forEach((s, i) =>
        speaker.speak(s, { onStart: i === 0 ? () => onStart() : undefined, onEnd: i === PASSAGE.length - 1 ? () => onEnd() : undefined }),
      );
      await started;
    }
    zero = performance.now();
    hooks.onPhase("listen");

    if (phrase) {
      await sleep(reading ? cueDelayMs(index) : 1000, signal);
      cueAt = Math.round(performance.now() - zero);
      hooks.onPhase("cue");
      await sleep(AFTER_CUE_MS, signal);
    } else {
      await finished;
      await sleep(AFTER_READING_MS, signal);
    }
  };

  try {
    const aborted = new Promise<never>((_, reject) => signal.addEventListener("abort", () => reject(signal.reason), { once: true }));
    aborted.catch(() => {});
    await Promise.race([steps(), listener.fatal, readingFailed, aborted]);
    speaker.cancel();
    await listener.finish();
  } finally {
    window.clearInterval(levelTimer);
    speaker.cancel();
    listener.abort();
  }

  return {
    id: crypto.randomUUID(),
    mode,
    scene,
    cueAt,
    heard: heard.map(({ at, text, final }) => ({ t: Math.round(at - zero), text, final })),
    levels: mic ? { from: Math.round(levelFrom - zero), stepMs: LEVEL_STEP_MS, db } : null,
    notes,
    override: null,
  };
}
