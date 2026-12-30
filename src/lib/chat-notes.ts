// 会話欄に、発言とは別に出すもの: 旅行を開いた・閉じたの区切りと、「新規の旅行」を押したときの最初の言葉。
// 画面の中だけで持ち、AI には送らない（会話はユーザーから始まり、交互に並ぶ決まりのため）。

// at は、何番目の発言の前に出すか。最後の発言のあとなら、発言の数と同じ
export type ChatNote = { at: number; kind: "greeting" | "opened" | "closed"; text: string };

export const CLOSED_TEXT = "旅行を閉じました。AI はここより前の会話を覚えていません";

export function addChatNote(notes: ChatNote[], note: ChatNote): ChatNote[] {
  // 同じ所の、まだ答えていない最初の言葉は、旅行が変わったら役目を終えるので外す。同じ種類の区切りも 1 つにする
  const rest = notes.filter((n) => n.at !== note.at || (n.kind !== "greeting" && n.kind !== note.kind));
  // 会話がまだないところに、区切りはいらない
  return note.kind !== "greeting" && note.at === 0 ? rest : [...rest, note];
}

const MAX_NAMES = 3;

// 「新規の旅行」を押したときの最初の言葉。地図で場所を選んでいれば、そこを回る旅行かを尋ねる
export function newTripGreeting(places: string[]): string {
  if (places.length === 0) return "どこに行きたいですか？";
  if (places.length === 1) return `${places[0]}に行く旅行にしますか？`;
  if (places.length <= MAX_NAMES) return `${places.join("と")}を回る旅行にしますか？`;
  return `${places.slice(0, MAX_NAMES).join("、")}など ${places.length} か所を回る旅行にしますか？`;
}
