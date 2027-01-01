// 聞き取りと読み上げの、調査用の記録（Issue #149）。iPad で何が起きているかを、プレビュー版の画面に出して確かめる。
// 話した言葉そのものは残さない。

const MAX_LINES = 600;
const EMPTY: readonly string[] = [];
let lines: readonly string[] = EMPTY;
const listeners = new Set<() => void>();

// 本番は独自ドメインなので、vercel.app で開いていればプレビュー版
export function isVoiceLogEnabled(): boolean {
  return typeof location !== "undefined" && location.hostname.endsWith(".vercel.app");
}

export function logVoice(text: string): void {
  if (!isVoiceLogEnabled()) return;
  const now = new Date();
  const time = [now.getHours(), now.getMinutes(), now.getSeconds()].map((n) => String(n).padStart(2, "0")).join(":");
  lines = [...lines, `${time}.${String(now.getMilliseconds()).padStart(3, "0")} ${text}`].slice(-MAX_LINES);
  listeners.forEach((l) => l());
}

export const getVoiceLog = () => lines;
export const getEmptyVoiceLog = () => EMPTY;

export function subscribeVoiceLog(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
