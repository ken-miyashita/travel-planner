// 音声認識と読み上げの共通の入口。AI パネルはこの形だけを使う。
// 音声認識はブラウザ標準（browser.ts）かクラウド（cloud.ts）で、recognizer.ts が選ぶ。読み上げは Google の声（google.ts）。替えるときも、この形に合わせる
// （docs/plan-develop-voice.md）。

import type { VoiceActivity } from "./voice-activity";

export type RecognizerHandlers = {
  onInterim: (text: string) => void; // 話している途中の文字起こし（いま話している区切りの分だけ）
  // 区切りが確定した文字起こし。ended が true なら、話し終わりまで確かめてある（続きを待たずに送ってよい）
  onFinal: (text: string, ended?: boolean) => void;
  onListeningChange: (listening: boolean) => void;
  // 人の声を録音しているか、文字になるのを待っている間は true。途中の文字を出せない方式でだけ呼ぶ
  onHearingChange?: (hearing: boolean) => void;
  // 読み上げ中に、大きい音がした・人の声だった・静かになった。文字になるとは限らない。エコーを消したマイクの音を測れる環境でだけ呼ぶ
  onVoice?: (activity: VoiceActivity) => void;
  onError: (message: string) => void; // 人に知らせるべき失敗（マイクが使えないなど）
};

export interface Recognizer {
  start(): void;
  stop(): void;
  // 読み上げの始まりと終わりを伝える。読み上げの声を消せない環境では、読み上げ中は聞き取りを止める
  setSpeaking(speaking: boolean): void;
}

export interface Speaker {
  // 文を読み上げの列に足す。前の文が終わってから読む。
  // onStart はその文を読み始めたとき、onEnd は最後まで読み終えたときに呼ぶ（止めたときは呼ばない）
  speak(text: string, hooks?: { onStart?: () => void; onEnd?: () => void }): void;
  // 読み上げを止め、列も空にする
  cancel(): void;
  // 読み上げの音量を下げる・元に戻す。止めると元に戻る
  setDucked(ducked: boolean): void;
  // 読み上げ中か。音声を待っている間と、列に文が残っている間も含む
  isSpeaking(): boolean;
}
