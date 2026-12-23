// 少しずつ届く返答を、読み上げられる文ごとに切り出す。
// 文の終わり（。！？!? と改行）まで届いた分を返し、残りは次の断片を待つ。

const END = /[。！？!?\n]+[」』）)]*/g;

export function takeSentences(buffer: string): { sentences: string[]; rest: string } {
  const sentences: string[] = [];
  let start = 0;
  for (const m of buffer.matchAll(END)) {
    const end = m.index + m[0].length;
    const s = buffer.slice(start, end).trim();
    if (s) sentences.push(s);
    start = end;
  }
  return { sentences, rest: buffer.slice(start) };
}
