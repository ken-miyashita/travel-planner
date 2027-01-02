// 音声認識の方式を選ぶ、ただ 1 つの場所。端末の種類で分けるのはここだけにし、それぞれの方式の中では分けない。
// - browser: ブラウザ標準の音声認識（browser.ts）
// - cloud: 開いたままのマイクを録音し、サーバーで文字にする（cloud.ts）

import { createBrowserRecognizer, isBrowserVoiceSupported } from "./browser";
import { createCloudRecognizer, isCloudVoiceSupported } from "./cloud";
import { isAppleTouchDevice } from "./device";
import type { Recognizer, RecognizerHandlers } from "./types";

export type RecognitionMethod = "browser" | "cloud";

// iPad・iPhone のブラウザの音声認識は、読み上げのあと 20〜40 秒、音を受け取れなくなることがある（Issue #149）。
// ほかの端末もクラウドにするときは、ここの条件を変える
export function recognitionMethod(): RecognitionMethod {
  return isAppleTouchDevice() ? "cloud" : "browser";
}

export function isVoiceSupported(): boolean {
  return recognitionMethod() === "cloud" ? isCloudVoiceSupported() : isBrowserVoiceSupported();
}

export function createRecognizer(handlers: RecognizerHandlers): Recognizer {
  return recognitionMethod() === "cloud" ? createCloudRecognizer(handlers) : createBrowserRecognizer(handlers);
}
