// ブラウザ標準の音声認識（Web Speech API の SpeechRecognition）。
// 読み上げは Google の声（google.ts）だけを使う（段階 3 で、ブラウザの声より明らかに自然だったため）。
// 日本語は Chrome が安定しているので、まずはパソコンの Chrome だけを対象にする。
// ブラウザの中でしか動かないので、Client Component から呼ぶ。

import { isAppleTouchDevice } from "./device";
import { echoCancelledMicrophone, NoEchoCancellationError, type Meter, type Microphone } from "./microphone";
import type { Recognizer, RecognizerHandlers } from "./types";
import { createVoiceActivityDetector, MEASURE_STEP_MS } from "./voice-activity";
import { logVoice } from "./voice-log";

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
  start(track?: MediaStreamTrack): void;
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
const RESTART_MS = 250;
// 読み終えてから聞き取りを再開するまで。スピーカーに残った声を拾わないように少し待つ
const RESUME_MS = 300;
// トラックを渡した認識が、この時間たっても始まらないか、始まってすぐ終わることがこの回数続いたら、渡すのをやめる
const TRACK_START_TIMEOUT_MS = 5000;
const TRACK_MIN_SESSION_MS = 1000;
const MAX_TRACK_FAILURES = 3;
// トラックを渡さない認識（iPad の Safari など）は、マイクが使えるようになるまで 20 秒以上かかることがある。
// それを待てるよう長くしたうえで、それでも始まらないときは、認識を捨てて聞き直す
const BROWSER_START_TIMEOUT_MS = 45_000;
// iPad・iPhone では、読み上げのあとの聞き取りが始まらないままになることがあるので、早めにやり直す（Issue #149）。
// 正常でも始まるまでに 2〜3 秒かかることがあるので、それより長くする
const APPLE_RESTART_TIMEOUT_MS = 4000;

// 話しかけを聞き続ける。Chrome は黙っていると自分で止まるので、止めるまで自動で再開する。
//
// 読み上げの声を拾わないための、2 つの動き方がある。
// - トラックを渡せる環境（パソコンの Chrome）: エコーキャンセルをかけたマイクの音を渡す。読み上げ中も聞き続け、
//   人の声らしい音がしたら、文字になる前に onVoice で知らせる
// - 渡せない環境（スマホなど）: ブラウザにマイクを開かせ、読み上げ中は聞き取りを止める
export function createBrowserRecognizer(handlers: RecognizerHandlers, microphone: Microphone = echoCancelledMicrophone): Recognizer {
  const Ctor = recognitionConstructor();
  if (!Ctor) throw new Error("このブラウザは音声認識に対応していません");

  let wanted = false;
  let recognition: SpeechRecognitionLike | null = null;
  let timer: number | undefined; // 次に聞き始める予定
  let watchdog: number | undefined;
  let audioCaptureFailures = 0;
  let startedOnce = false; // 一度でも始まったか。初めては、人がマイクの許可を選ぶのを待つ
  let sessions = 0; // 調査用の記録に出す番号

  let useTrack = microphone.supported();
  let track: MediaStreamTrack | null = null;
  let opening = 0; // マイクを開いている途中なら、その番号。止めたあとで開いたマイクを見分ける
  let lastOpening = 0;
  let trackFailures = 0;
  let speaking = false;
  let meter: Meter | null = null;
  let meterTimer: number | undefined;
  const detector = createVoiceActivityDetector();

  const muted = () => speaking && !useTrack;

  function schedule(ms: number) {
    window.clearTimeout(timer);
    timer = window.setTimeout(listen, ms);
  }

  // 読み上げ中だけ、マイクの音を測って、人の声を探す
  function watchVoice() {
    if (!speaking || !meter) {
      if (meterTimer !== undefined) window.clearInterval(meterTimer);
      meterTimer = undefined;
      if (detector.reset()) handlers.onVoice?.("end");
      return;
    }
    meterTimer ??= window.setInterval(() => {
      if (!meter) return;
      const activity = detector.feed(meter.read(), Date.now());
      if (activity) handlers.onVoice?.(activity);
    }, MEASURE_STEP_MS);
  }

  function closeTrack() {
    opening = 0;
    meter?.close();
    meter = null;
    watchVoice();
    if (track) track.onended = null;
    track?.stop();
    track = null;
  }

  // 聞き直しても同じなので、止めて知らせる
  function fail(error: string) {
    wanted = false;
    closeTrack();
    handlers.onError(ERROR_MESSAGES[error]);
  }

  // マイクが一時的に使えないだけなら、何度か静かに聞き直す。まだ試せるなら true
  function retryAudioCapture() {
    if (!wanted || audioCaptureFailures >= MAX_AUDIO_CAPTURE_RETRIES) return false;
    audioCaptureFailures++;
    return true;
  }

  function stopUsingTrack() {
    useTrack = false;
    closeTrack();
  }

  function openTrack() {
    const id = ++lastOpening;
    opening = id;
    microphone.open().then(
      (opened) => {
        if (opening !== id) return opened.stop(); // 許可を待っている間に止めた
        opening = 0;
        track = opened;
        try {
          meter = microphone.meter(opened);
        } catch {
          // 大きさを測れなくても、聞き取りはできる
        }
        watchVoice();
        // イヤホンを抜いたときなど。認識を終わらせると、マイクを開き直して聞き直す
        opened.onended = () => recognition?.abort();
        listen();
      },
      (e: unknown) => {
        if (opening !== id) return;
        opening = 0;
        const name = e instanceof Error ? e.name : "";
        if (name === "NotAllowedError") return fail("not-allowed");
        if (e instanceof NoEchoCancellationError || e instanceof TypeError || name === "OverconstrainedError") {
          stopUsingTrack();
          return listen();
        }
        if (retryAudioCapture()) schedule(RESTART_MS);
        else fail("audio-capture");
      },
    );
  }

  function listen() {
    if (!wanted || recognition || opening || muted()) return;
    if (!useTrack) return open(null);
    if (track?.readyState === "live") return open(track);
    closeTrack();
    openTrack();
  }

  function open(source: MediaStreamTrack | null) {
    const r = new Ctor!();
    const label = `聞き取り${++sessions}`;
    const openedAt = Date.now();
    let startedAt: number | null = null;
    let heard = false;
    let networkError = false;
    let interimShown = false;
    r.lang = "ja-JP";
    r.continuous = true;
    r.interimResults = true;
    r.onstart = () => {
      if (recognition !== r) return;
      window.clearTimeout(watchdog);
      startedAt = Date.now();
      startedOnce = true;
      logVoice(`${label}: 開始（${startedAt - openedAt}ms）`);
      handlers.onListeningChange(true);
    };
    r.onresult = (e) => {
      if (recognition !== r || muted()) return; // 止めたあとに届いた分
      audioCaptureFailures = 0;
      if (!heard) logVoice(`${label}: 言葉が届いた`);
      heard = true;
      let interim = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const result = e.results[i];
        const text = result[0].transcript;
        if (result.isFinal) handlers.onFinal(text);
        else interim += text;
      }
      interimShown = interim !== "";
      handlers.onInterim(interim);
    };
    r.onerror = (e) => {
      if (recognition !== r) return;
      logVoice(`${label}: エラー ${e.error}`);
      // no-speech（しばらく黙っていた）と aborted（自分で止めた）は、知らせなくてよい
      if (e.error === "no-speech" || e.error === "aborted") return;
      if (e.error === "network") networkError = true;
      // audio-capture は、iPad の Safari などで、画面の操作や読み上げのあとに一時的に起きることがある。
      // マイクがつながっていれば再開で直るので、何度か静かに再開してから知らせる
      if (e.error === "audio-capture" && retryAudioCapture()) return; // wanted のまま。onend が再開する
      if (e.error === "not-allowed" || e.error === "service-not-allowed" || e.error === "audio-capture") return fail(e.error);
      handlers.onError(ERROR_MESSAGES[e.error] ?? `音声認識でエラーが起きました（${e.error}）`);
    };
    r.onend = () => {
      if (recognition !== r) return;
      window.clearTimeout(watchdog);
      recognition = null;
      logVoice(`${label}: 終了（言葉${heard ? "あり" : "なし"}）`);
      handlers.onListeningChange(false);
      if (interimShown) handlers.onInterim(""); // 途中の文字は、もう確定しない
      if (source) {
        const short = !heard && (startedAt === null || Date.now() - startedAt < TRACK_MIN_SESSION_MS);
        // 通信の失敗と、マイクが外れたのは、トラックを渡したせいではない
        if (!short) trackFailures = 0;
        else if (!networkError && source.readyState === "live") trackFailures++;
        if (trackFailures >= MAX_TRACK_FAILURES) stopUsingTrack();
      }
      if (wanted) schedule(RESTART_MS);
    };
    recognition = r;
    logVoice(`${label}: 開始を頼んだ`);
    const browserTimeout = startedOnce && isAppleTouchDevice() ? APPLE_RESTART_TIMEOUT_MS : BROWSER_START_TIMEOUT_MS;
    watchdog = window.setTimeout(() => {
      logVoice(`${label}: 始まらないので、やり直す`);
      try {
        r.abort();
      } catch {
        // 捨てるので、失敗してもよい
      }
      r.onend?.(); // abort() しても終わりの知らせが来ないことに備える
    }, source ? TRACK_START_TIMEOUT_MS : browserTimeout);
    try {
      if (source) r.start(source);
      else r.start();
    } catch {
      r.onend?.();
    }
  }

  // 読み上げで止めるときは、終わりの知らせを待たずに、その認識を捨てる。
  // 知らせが来ないと、認識が動いているままに見えて、読み終えても聞き直せなくなる
  function discardRecognition() {
    const r = recognition;
    if (!r) return;
    window.clearTimeout(watchdog);
    recognition = null;
    logVoice("読み上げのため、聞き取りを止めた");
    try {
      r.abort();
    } catch {
      // 捨てるので、失敗してもよい
    }
    handlers.onListeningChange(false);
    handlers.onInterim("");
  }

  return {
    start() {
      if (wanted) return;
      wanted = true;
      audioCaptureFailures = 0;
      listen();
    },
    stop() {
      wanted = false;
      window.clearTimeout(timer);
      window.clearTimeout(watchdog);
      const r = recognition;
      recognition = null;
      r?.abort();
      closeTrack();
    },
    setSpeaking(on) {
      speaking = on;
      watchVoice();
      if (useTrack) return;
      if (on) discardRecognition(); // 聞き直しは、listen() が読み終わるまで待たせる
      else if (wanted) schedule(RESUME_MS);
    },
  };
}
