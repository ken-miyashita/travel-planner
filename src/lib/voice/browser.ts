// ブラウザ標準の音声認識（Web Speech API の SpeechRecognition）。
// 読み上げは Google の声（google.ts）だけを使う（段階 3 で、ブラウザの声より明らかに自然だったため）。
// 日本語は Chrome が安定しているので、まずはパソコンの Chrome だけを対象にする。
// ブラウザの中でしか動かないので、Client Component から呼ぶ。

import type { Recognizer, RecognizerHandlers } from "./types";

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
  return recognitionConstructor() !== null && typeof Audio !== "undefined";
}

const ERROR_MESSAGES: Record<string, string> = {
  "not-allowed": "マイクが使えません。ブラウザのアドレスバーの左のボタンから、マイクを許可してください",
  "service-not-allowed": "このブラウザでは音声認識を使えません",
  "audio-capture": "マイクが見つかりません",
  network: "音声認識につながりませんでした（ネットワーク）",
};

const MAX_AUDIO_CAPTURE_RETRIES = 5;

// 話しかけを聞き続ける。Chrome は黙っていると自分で止まるので、止めるまで自動で再開する。
export function createBrowserRecognizer(handlers: RecognizerHandlers): Recognizer {
  const Ctor = recognitionConstructor();
  if (!Ctor) throw new Error("このブラウザは音声認識に対応していません");

  let wanted = false;
  let recognition: SpeechRecognitionLike | null = null;
  let restartTimer: number | undefined;
  let audioCaptureFailures = 0;

  function open() {
    const r = new Ctor!();
    r.lang = "ja-JP";
    r.continuous = true;
    r.interimResults = true;
    r.onstart = () => handlers.onListeningChange(true);
    r.onresult = (e) => {
      audioCaptureFailures = 0;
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
      // audio-capture は、iPad の Safari などで、画面の操作や読み上げのあとに一時的に起きることがある。
      // マイクがつながっていれば再開で直るので、何度か静かに再開してから知らせる
      if (e.error === "audio-capture" && wanted && audioCaptureFailures < MAX_AUDIO_CAPTURE_RETRIES) {
        audioCaptureFailures++;
        return; // wanted のまま。onend が再開する
      }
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
      audioCaptureFailures = 0;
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
