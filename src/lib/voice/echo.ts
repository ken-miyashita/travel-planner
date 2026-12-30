// マイクをつけたまま読み上げると、AI 自身の声をマイクが拾うことがある。
// 聞き取った言葉が、いま読み上げている返答とほぼ同じなら、人が話しかけたのではないとみなす。
// 聞き取りは少し違う字になることがあるので、2 文字ずつの並びがどれだけ重なるかで比べる。

function normalize(s: string) {
  return s.normalize("NFKC").replace(/[\s、。，．,.！？!?「」『』（）()・…ー〜~]/g, "").toLowerCase();
}

function bigrams(s: string) {
  const out: string[] = [];
  for (let i = 0; i < s.length - 1; i++) out.push(s.slice(i, i + 2));
  return out;
}

export const ECHO_THRESHOLD = 0.6;

// 読み上げの終わりの何文字までのずれなら、「読み上げの終わり」とみなすか
const TAIL_SLACK = 3;
// これより短い一致は、人の言葉と偶然重なっただけかもしれないので、取り除かない
const MIN_TAIL_CHARS = 3;
// 取り除くときは、人の言葉まで削らないよう、全体を見るときより厳しく比べる
const STRIP_THRESHOLD = 0.75;

// 読み上げの直後に人が話すと、聞き取りの文字起こしは「読み上げの最後の部分＋人の言葉」になることがある。
// 先頭の、読み上げの終わりと一致する部分を取り除いて、人の言葉だけを返す。全部が読み上げ声なら空にする。
export function stripEcho(heard: string, spoken: string): string {
  const s = normalize(spoken);
  if (!s) return heard;
  // 長い先頭から順に、「読み上げの終わりの同じくらいの長さ」とほぼ同じかを調べる
  for (let k = heard.length; k >= 1; k--) {
    const prefix = heard.slice(0, k);
    const n = normalize(prefix).length;
    if (n < MIN_TAIL_CHARS) break; // 短くなるほど偶然の一致になるので、ここで打ち切る
    const window = s.slice(-(n + TAIL_SLACK));
    // 先頭の終わりの 2 文字も読み上げに出てくること（人の言葉の頭まで取り込まないため）
    if (!window.includes(normalize(prefix).slice(-2))) continue;
    if (isLikelyEcho(prefix, window, STRIP_THRESHOLD)) {
      return heard.slice(k).replace(/^[\s、。，．,.！？!?]+/, "");
    }
  }
  return heard;
}

export function isLikelyEcho(heard: string, spoken: string, threshold = ECHO_THRESHOLD): boolean {
  const h = normalize(heard);
  const s = normalize(spoken);
  if (!h || !s) return false;
  if (s.includes(h)) return true;
  const grams = bigrams(h);
  if (grams.length === 0) return false; // 1 文字だけでは分からないので、人の声として扱う
  const spokenGrams = new Set(bigrams(s));
  const hits = grams.filter((g) => spokenGrams.has(g)).length;
  return hits / grams.length >= threshold;
}
