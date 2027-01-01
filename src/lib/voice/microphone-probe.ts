// 調査用（Issue #149）。iPad・iPhone で、マイクを開いたまま読み上げても、音が届き続けるかを確かめる。
// 音声認識はしない。音量だけを測って「音声の記録」に出し、音は残さず、どこにも送らない。

import type { Recognizer, RecognizerHandlers } from "./types";
import { measure, MEASURE_WINDOW_MS, MIN_PERIODICITY, VOICE_DB, type Measure } from "./voice-activity";
import { logVoice } from "./voice-log";

const MEASURE_MS = 50;
const REPORT_MS = 2000;
const SILENT_DB = -99; // measure() の一番小さい値は -100。まったく音が届いていないとみなす

type ProbeMeter = { read: () => Measure; state: () => string; resume: () => void; close: () => void };
export type ProbeDeps = {
  open: () => Promise<MediaStreamTrack>;
  createMeter: (track: MediaStreamTrack) => ProbeMeter;
};

const browserDeps: ProbeDeps = {
  async open() {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
    return stream.getAudioTracks()[0];
  },
  createMeter(track) {
    const context = new AudioContext();
    context.onstatechange = () => logVoice(`マイク: 測る部品の状態 ${context.state}`);
    const analyser = context.createAnalyser();
    const length = Math.round((context.sampleRate * MEASURE_WINDOW_MS) / 1000);
    analyser.fftSize = 2 ** Math.ceil(Math.log2(length));
    context.createMediaStreamSource(new MediaStream([track])).connect(analyser);
    const samples = new Float32Array(analyser.fftSize);
    const resume = () => void context.resume().catch(() => {});
    resume();
    return {
      read() {
        analyser.getFloatTimeDomainData(samples);
        return measure(samples.subarray(-length), context.sampleRate);
      },
      state: () => context.state,
      resume,
      close: () => void context.close(),
    };
  },
};

export function createMicrophoneProbe(handlers: Pick<RecognizerHandlers, "onListeningChange" | "onError">, deps: ProbeDeps = browserDeps): Recognizer {
  let generation = 0; // 止めたあとで開いたマイクを見分ける
  let wanted = false;
  let speaking = false;
  let track: MediaStreamTrack | null = null;
  let meter: ProbeMeter | null = null;
  let timer: ReturnType<typeof setInterval> | undefined;
  let measures: Measure[] = [];
  let reportedAt = 0;

  function report() {
    reportedAt = Date.now();
    if (!measures.length || !meter || !track) return;
    const percent = (test: (m: Measure) => boolean) => Math.round((measures.filter(test).length / measures.length) * 100);
    const loudest = Math.round(Math.max(...measures.map((m) => m.db)));
    const voice = percent((m) => m.db > VOICE_DB && m.periodicity > MIN_PERIODICITY);
    const silent = percent((m) => m.db <= SILENT_DB);
    const trouble = [
      track.muted && "ミュート中",
      track.readyState !== "live" && "マイクが終わっている",
      meter.state() !== "running" && `測る部品が ${meter.state()}`,
    ].filter(Boolean);
    logVoice(`マイク（${speaking ? "読み上げ中" : "待ち"}）: 最大${loudest}dB 声${voice}% 音なし${silent}%${trouble.length ? ` ★${trouble.join("・")}` : ""}`);
    measures = [];
  }

  function close() {
    clearInterval(timer);
    timer = undefined;
    meter?.close();
    meter = null;
    if (track) {
      track.onmute = track.onunmute = track.onended = null;
      track.stop();
    }
    track = null;
    measures = [];
  }

  function watch(opened: MediaStreamTrack) {
    track = opened;
    opened.onmute = () => {
      logVoice("マイク: ★ミュートされた");
      handlers.onListeningChange(false);
    };
    opened.onunmute = () => {
      logVoice("マイク: ミュートが解けた");
      handlers.onListeningChange(true);
    };
    opened.onended = () => {
      logVoice("マイク: ★終わった");
      handlers.onListeningChange(false);
    };
    const m = deps.createMeter(opened);
    meter = m;
    reportedAt = Date.now();
    timer = setInterval(() => {
      measures.push(m.read());
      if (Date.now() - reportedAt < REPORT_MS) return;
      report();
      if (m.state() !== "running") m.resume();
    }, MEASURE_MS);
    handlers.onListeningChange(!opened.muted);
  }

  return {
    start() {
      if (wanted) return;
      wanted = true;
      const id = ++generation;
      const askedAt = Date.now();
      logVoice("マイク: 開くのを頼んだ（調査用。言葉は聞き取らない）");
      deps
        .open()
        .then((opened) => {
          if (id !== generation) return opened.stop();
          logVoice(`マイク: 開いた（${Date.now() - askedAt}ms、エコー消し ${opened.getSettings().echoCancellation ?? "不明"}）`);
          watch(opened);
        })
        .catch((e: unknown) => {
          if (id !== generation) return;
          close();
          logVoice(`マイク: ★開けなかった（${e instanceof Error ? `${e.name}: ${e.message}` : String(e)}）`);
          handlers.onListeningChange(false);
          handlers.onError("マイクを開けませんでした（調査用の版です）");
        });
    },
    stop() {
      if (!wanted) return;
      wanted = false;
      generation++;
      close();
      logVoice("マイク: 閉じた");
    },
    setSpeaking(on) {
      if (on === speaking) return;
      report(); // 読み上げ中と待ちの分を混ぜない
      speaking = on;
    },
  };
}
