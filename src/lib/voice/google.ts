// Google の声（Chirp 3: HD）で読み上げる（docs/plan-develop-voice.md の段階 3）。
// lib/voice/types.ts の Speaker の形で、AI パネルから使う。
//
// 文ごとに /api/tts に頼んで MP3 を受け取り、順に鳴らす。頼むのは文を積んだときなので、
// 前の文を鳴らしている間に次の文の音声が届き、つなぎ目で待たずに済む。
// 音声を受け取れなかった文や鳴らせなかった文は飛ばし、onError で知らせて次の文に進む。

import { isAppleTouchDevice } from "./device";
import type { Speaker } from "./types";
import { logVoice } from "./voice-log";

type Hooks = { onStart?: () => void; onEnd?: () => void };

// 鳴らす部品。テストでは偽物に替える
export type AudioPlayer = {
  // 鳴らし始めたら onStart、最後まで鳴ったら onEnd、鳴らせなかったら onError を呼ぶ
  play(handlers: { onStart: () => void; onEnd: () => void; onError: () => void }): void;
  stop(): void;
  setVolume?(volume: number): void; // 0〜1
};

// 人が話し始めたらしいときの音量
const DUCKED_VOLUME = 0.2;

export type GoogleSpeakerDeps = {
  fetchAudio: (text: string, signal: AbortSignal) => Promise<Blob>;
  createPlayer: (audio: Blob) => AudioPlayer;
  onError?: (error: unknown) => void; // 文を読めなかったことを知らせる
  onSpeakingChange?: (speaking: boolean) => void; // isSpeaking() が変わったことを知らせる。続きの文があれば、文の間では知らせない
};

type Item = { text: string; hooks?: Hooks; audio: Promise<Blob> };

export function createGoogleSpeaker(deps: GoogleSpeakerDeps): Speaker {
  const queue: Item[] = [];
  let controller = new AbortController();
  let generation = 0; // cancel() の前に始めた処理の知らせを数えないため
  let current: Item | null = null; // 鳴らしている（または音声を待っている）文
  let player: AudioPlayer | null = null;
  let ducked = false;
  let told = false; // 最後に知らせた isSpeaking()

  const isSpeaking = () => current !== null || queue.length > 0;

  function tellSpeaking() {
    if (told === isSpeaking()) return;
    told = !told;
    deps.onSpeakingChange?.(told);
  }

  function finish(gen: number, item: Item) {
    if (gen !== generation) return;
    current = null;
    player = null;
    item.hooks?.onEnd?.();
    next();
    tellSpeaking();
  }

  function next() {
    if (current) return;
    const item = queue.shift();
    if (!item) return;
    current = item;
    const gen = generation;

    item.audio.then(
      (audio) => {
        if (gen !== generation) return;
        const p = deps.createPlayer(audio);
        player = p;
        if (ducked) p.setVolume?.(DUCKED_VOLUME);
        p.play({
          onStart: () => {
            if (gen === generation) item.hooks?.onStart?.();
          },
          onEnd: () => finish(gen, item),
          onError: () => {
            if (gen !== generation) return;
            skip(gen, item, new Error("音声を鳴らせませんでした"));
          },
        });
      },
      (error: unknown) => {
        if (gen !== generation) return;
        skip(gen, item, error);
      },
    );
  }

  function skip(gen: number, item: Item, error: unknown) {
    deps.onError?.(error);
    finish(gen, item);
  }

  return {
    speak(text, hooks) {
      const audio = deps.fetchAudio(text, controller.signal);
      audio.catch(() => {}); // 鳴らす順が来る前に失敗しても、知らせは next() で受け取る
      queue.push({ text, hooks, audio });
      next();
      tellSpeaking();
    },
    cancel() {
      generation += 1;
      controller.abort();
      controller = new AbortController();
      queue.length = 0;
      player?.stop();
      player = null;
      current = null;
      ducked = false;
      tellSpeaking();
    },
    setDucked(on) {
      ducked = on;
      player?.setVolume?.(on ? DUCKED_VOLUME : 1);
    },
    isSpeaking,
  };
}

// ---- ブラウザでの中身 ----

export async function fetchTtsAudio(text: string, signal: AbortSignal): Promise<Blob> {
  const res = await fetch("/api/tts", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ text }),
    signal,
  });
  if (!res.ok) throw new Error(`読み上げの音声を受け取れませんでした（${res.status}）`);
  return await res.blob();
}

// iPad・iPhone（Safari 系。Chrome も同じ）は、画面を触った操作の中で鳴らし始めた Audio 要素でないと、
// あとから（音声を受け取ったあとに）鳴らそうとしても止められる。そこで 1 つの要素を使い回し、
// 画面を触ったときに無音で一度鳴らして「許された要素」にしておく。
const SILENT_WAV =
  "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=";
let sharedEl: HTMLAudioElement | null = null;
let inUse = false;

// 無音の再生も、聞き取りを乱すおそれがあるので、一度許されたら繰り返さない（Issue #149）
let unlocked = false;

function getSharedEl(): HTMLAudioElement {
  sharedEl ??= new Audio();
  return sharedEl;
}

const errorName = (e: unknown) => (e instanceof Error ? e.name : String(e));

// 画面を触った操作の中で呼ぶ。読み上げ中は触らない
export function unlockAudio(): void {
  if (typeof Audio === "undefined" || inUse || unlocked || !isAppleTouchDevice()) return;
  const el = getSharedEl();
  el.src = SILENT_WAV;
  el.play().then(
    () => {
      unlocked = true;
      logVoice("無音の再生に成功");
      if (!inUse) el.pause();
    },
    (e: unknown) => logVoice(`無音の再生に失敗: ${errorName(e)}`),
  );
}

export function createAudioElementPlayer(audio: Blob): AudioPlayer {
  const url = URL.createObjectURL(audio);
  // 音声要素を使い回すのは、iPad・iPhone だけ。パソコンの Chrome は文ごとに新しい要素で鳴らす
  // （使い回すと、複数の文のうち 1 つおきに鳴らなくなった）
  const shared = isAppleTouchDevice();
  const el = shared ? getSharedEl() : new Audio();
  let done = false;
  const release = () => {
    if (done) return;
    done = true;
    if (shared) inUse = false;
    el.onplaying = el.onended = el.onerror = null;
    URL.revokeObjectURL(url);
  };
  return {
    play({ onStart, onEnd, onError }) {
      let started = false;
      if (shared) inUse = true;
      el.src = url;
      // 読み終わりと失敗は、どちらか 1 回だけ知らせる（play() の失敗と onerror が両方来ることがある）
      const settle = (fn: () => void) => {
        if (done) return;
        release();
        fn();
      };
      el.onplaying = () => {
        if (started) return;
        started = true;
        logVoice("読み上げ: 鳴り始めた");
        onStart();
      };
      el.onended = () => settle(onEnd);
      el.onerror = () => {
        logVoice(`読み上げ: 再生エラー（コード ${el.error?.code ?? "不明"}）`);
        settle(onError);
      };
      logVoice("読み上げ: 再生を頼んだ");
      el.play().catch((e: unknown) => {
        if (!done) {
          logVoice(`読み上げ: 再生を断られた（${errorName(e)}）`);
          unlocked = false; // 次に画面を触ったときに、許しを取り直す
        }
        settle(onError);
      });
    },
    stop() {
      el.onplaying = el.onended = el.onerror = null;
      el.pause();
      release();
    },
    setVolume(volume) {
      el.volume = volume;
    },
  };
}
