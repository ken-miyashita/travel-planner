// ブラウザ標準の音声認識（Web Speech API の SpeechRecognition）と読み上げ（speechSynthesis）。
// 日本語は Chrome が安定しているので、まずはパソコンの Chrome だけを対象にする。
// ブラウザの中でしか動かないので、Client Component から呼ぶ。

import type { Recognizer, RecognizerHandlers, Speaker } from "./types";

// SpeechRecognition は TypeScript の型にないブラウザもあるので、使う分だけ書く
type RecognitionResult = { isFinal: boolean; 0: { transcript: string } };
type RecognitionEvent = { resultIndex: number; results: ArrayLike<RecognitionResult> };
type RecognitionErrorEvent = { error: string };
type SpeechRecognitionLike = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: RecognitionEvent) => void) | null;
  onerror: ((e: RecognitionErrorEvent) => void) | null;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
};
type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

function recognitionConstructor(): SpeechRecognitionConstructor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function isBrowserVoiceSupported() {
  return recognitionConstructor() !== null && typeof window !== "undefined" && "speechSynthesis" in window;
}

const ERROR_MESSAGES: Record<string, string> = {
  "not-allowed": "マイクが使えません。ブラウザのアドレスバーの左のボタンから、マイクを許可してください",
  "service-not-allowed": "このブラウザでは音声認識を使えません",
  "audio-capture": "マイクが見つかりません",
  network: "音声認識につながりませんでした（ネットワーク）",
};

// 話しかけを聞き続ける。Chrome は黙っていると自分で止まるので、止めるまで自動で再開する。
export function createBrowserRecognizer(handlers: RecognizerHandlers): Recognizer {
  const Ctor = recognitionConstructor();
  if (!Ctor) throw new Error("このブラウザは音声認識に対応していません");

  let wanted = false;
  let recognition: SpeechRecognitionLike | null = null;
  let restartTimer: number | undefined;

  function open() {
    const r = new Ctor!();
    r.lang = "ja-JP";
    r.continuous = true;
    r.interimResults = true;
    r.onstart = () => handlers.onListeningChange(true);
    r.onresult = (e) => {
      let interim = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const result = e.results[i];
        const text = result[0].transcript;
        if (result.isFinal) handlers.onFinal(text);
        else interim += text;
      }
      handlers.onInterim(interim);
    };
    r.onerror = (e) => {
      // no-speech（しばらく黙っていた）と aborted（自分で止めた）は、知らせなくてよい
      if (e.error === "no-speech" || e.error === "aborted") return;
      const message = ERROR_MESSAGES[e.error];
      if (e.error === "not-allowed" || e.error === "service-not-allowed" || e.error === "audio-capture") {
        wanted = false; // 再開しても同じなので止める
      }
      handlers.onError(message ?? `音声認識でエラーが起きました（${e.error}）`);
    };
    r.onend = () => {
      handlers.onListeningChange(false);
      recognition = null;
      if (wanted) restartTimer = window.setTimeout(open, 250);
    };
    recognition = r;
    r.start();
  }

  return {
    start() {
      if (wanted) return;
      wanted = true;
      open();
    },
    stop() {
      wanted = false;
      window.clearTimeout(restartTimer);
      recognition?.abort();
      recognition = null;
    },
  };
}

// 日本語の声を選ぶ。Chrome の「Google 日本語」は自然に聞こえるので、あれば使う
function pickVoice(): SpeechSynthesisVoice | null {
  const voices = window.speechSynthesis.getVoices().filter((v) => v.lang.replace("_", "-").startsWith("ja"));
  return voices.find((v) => v.name.includes("Google")) ?? voices[0] ?? null;
}

export function createBrowserSpeaker(): Speaker {
  const synth = window.speechSynthesis;
  let pending = 0;
  let generation = 0; // cancel() の前に積んだ文の終わりの知らせを数えないため
  let lastEndedAt = 0;
  let voice = pickVoice();
  // 声の一覧は、あとから読み込まれることがある
  synth.addEventListener("voiceschanged", () => {
    voice = pickVoice();
  });

  return {
    speak(text, hooks) {
      const u = new SpeechSynthesisUtterance(text);
      u.lang = "ja-JP";
      if (voice) u.voice = voice;
      u.rate = 1.1;
      const gen = generation;
      const done = () => {
        if (gen === generation) pending = Math.max(0, pending - 1);
        lastEndedAt = Date.now();
      };
      u.onstart = () => {
        if (gen === generation) hooks?.onStart?.();
      };
      u.onend = () => {
        done();
        if (gen === generation) hooks?.onEnd?.();
      };
      u.onerror = done;
      pending += 1;
      synth.speak(u);
    },
    cancel() {
      generation += 1;
      pending = 0;
      lastEndedAt = Date.now();
      synth.cancel();
    },
    isSpeaking(withinMs = 0) {
      return pending > 0 || synth.speaking || Date.now() - lastEndedAt < withinMs;
    },
  };
}
