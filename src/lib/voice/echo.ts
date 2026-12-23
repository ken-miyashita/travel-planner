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
