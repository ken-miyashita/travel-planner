// 音声認識と読み上げの共通の入口。チャットパネルはこの形だけを使う。
// 音声認識はブラウザ標準（browser.ts）、読み上げは Google の声（google.ts）。替えるときも、この形に合わせる
// （docs/plan-develop-voice.md）。

export type RecognizerHandlers = {
  onInterim: (text: string) => void; // 話している途中の文字起こし（いま話している区切りの分だけ）
  onFinal: (text: string) => void; // 区切りが確定した文字起こし
  onListeningChange: (listening: boolean) => void;
  onError: (message: string) => void; // 人に知らせるべき失敗（マイクが使えないなど）
};

export interface Recognizer {
  start(): void;
  stop(): void;
}

export interface Speaker {
  // 文を読み上げの列に足す。前の文が終わってから読む。
  // onStart はその文を読み始めたとき、onEnd は最後まで読み終えたときに呼ぶ（止めたときは呼ばない）
  speak(text: string, hooks?: { onStart?: () => void; onEnd?: () => void }): void;
  // 読み上げを止め、列も空にする
  cancel(): void;
  // 読み上げ中か。withinMs を渡すと、読み終えてからその時間内も読み上げ中とみなす
  // （読み終えた直後に、マイクが拾った読み上げ声の文字起こしが届くことがあるため）
  isSpeaking(withinMs?: number): boolean;
}
