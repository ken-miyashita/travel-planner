// 読み上げる文の中の地名を見つけ、地図のピンを目立たせる期間を決める（docs/plan-develop-voice.md の段階 4）。
//
// ブラウザ標準の読み上げは、何文字目を読んでいるかを教えてくれないことがある（Chrome の Google の声など）。
// そこで、文を読み始めた時刻と、1 秒に何文字読むかの見積もりから、地名を言う時刻を計算する。

export type Mention = { name: string; start: number; end: number }; // 文字の位置（end は含まない）

// 文の中の地名を見つける。重なるときは長い地名を優先する（「清水寺」があれば「清水」は数えない）。
export function findPlaceMentions(text: string, names: string[]): Mention[] {
  const sorted = [...new Set(names.filter((n) => n.length > 0))].sort((a, b) => b.length - a.length);
  const taken = new Array<boolean>(text.length).fill(false);
  const found: Mention[] = [];
  for (const name of sorted) {
    let from = 0;
    for (;;) {
      const start = text.indexOf(name, from);
      if (start < 0) break;
      const end = start + name.length;
      if (!taken.slice(start, end).some(Boolean)) {
        found.push({ name, start, end });
        taken.fill(true, start, end);
      }
      from = start + 1;
    }
  }
  return found.sort((a, b) => a.start - b.start);
}

export type HighlightWindow = { name: string; startMs: number; endMs: number }; // 文を読み始めてからの時間

// 地名を言う 0.5 秒前から、言い終えた 2 秒後までを、目立たせる期間にする（言い終えたあとも、地図で探す間は動かしておく）
export const HIGHLIGHT_LEAD_MS = 500;
export const HIGHLIGHT_TRAIL_MS = 2000;

// 地名を言う lead ミリ秒前から、言い終えた trail ミリ秒後までを、目立たせる期間にする。
// 文の頭にある地名は、読み始める前には目立たせられないので、読み始めたときからにする。
export function highlightWindows(
  mentions: Mention[],
  charsPerSec: number,
  leadMs = HIGHLIGHT_LEAD_MS,
  trailMs = HIGHLIGHT_TRAIL_MS,
): HighlightWindow[] {
  const msPerChar = 1000 / charsPerSec;
  return mentions.map((m) => ({
    name: m.name,
    startMs: Math.max(0, m.start * msPerChar - leadMs),
    endMs: m.end * msPerChar + trailMs,
  }));
}

export const DEFAULT_CHARS_PER_SEC = 8;

// 読み終えた文の長さと、かかった時間から、1 秒に読む文字数の見積もりを直す。
// 1 回で大きく変わらないよう、前の見積もりと混ぜる。短すぎる文はあてにならないので使わない。
export function updateCharsPerSec(prev: number, chars: number, durationMs: number): number {
  if (chars < 5 || durationMs < 300) return prev;
  const measured = chars / (durationMs / 1000);
  if (!Number.isFinite(measured) || measured < 2 || measured > 30) return prev;
  return prev * 0.5 + measured * 0.5;
}
