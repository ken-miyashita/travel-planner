// マイクをつけたまま読み上げると、AI 自身の声をマイクが拾うことがある。
// 聞き取った言葉が、いま読み上げている返答とほぼ同じなら、人が話しかけたのではないとみなす。
// 聞き取りは少し違う字になることがあるので、2 文字ずつの並びがどれだけ重なるかで比べる。

// 漢数字の一桁は算用数字にそろえる（「二泊」と「2泊」を同じとみなす）。両方に同じ決まりで使うので、「三重」のような地名も比べられる
const KANJI_DIGITS = "〇一二三四五六七八九";

function normalize(s: string) {
  return s
    .normalize("NFKC")
    .replace(/[\s、。，．,.！？!?「」『』（）()・…ー〜~]/g, "")
    .replace(/[〇一二三四五六七八九]/g, (c) => String(KANJI_DIGITS.indexOf(c)))
    .toLowerCase();
}

function bigrams(s: string) {
  const out: string[] = [];
  for (let i = 0; i < s.length - 1; i++) out.push(s.slice(i, i + 2));
  return out;
}

export const ECHO_THRESHOLD = 0.6;

export function isLikelyEcho(heard: string, spoken: string): boolean {
  const h = normalize(heard);
  const s = normalize(spoken);
  if (!h || !s) return false;
  if (s.includes(h)) return true;
  const grams = bigrams(h);
  if (grams.length === 0) return false; // 1 文字だけでは分からないので、人の声として扱う
  const spokenGrams = new Set(bigrams(s));
  const hits = grams.filter((g) => spokenGrams.has(g)).length;
  return hits / grams.length >= ECHO_THRESHOLD;
}

// 読み上げ中に、これ以下の長さの途中の聞き取りは、続きが届くまで止める判断を待つ
export const SHORT_INTERIM_MAX = 3;

// 短くてもすぐ止める言葉
const STOP_WORDS = ["止めて", "とめて", "待って", "まって", "ストップ", "すとっぷ", "ちょっと", "stop"];

// 人が止めようとしている言葉か。読み上げている文にその言葉があるときは、AI の声として扱う
export function isStopCommand(heard: string, spoken: string): boolean {
  const h = normalize(heard);
  const s = normalize(spoken);
  return STOP_WORDS.some((w) => h.includes(w) && !s.includes(w));
}

// 読み上げ中の途中の聞き取りだけでは、止めるかどうか決められないほど短いか
export function shouldWaitForMore(heard: string, spoken: string): boolean {
  const h = normalize(heard);
  if (!h || h.length > SHORT_INTERIM_MAX) return false;
  return !isStopCommand(heard, spoken);
}
