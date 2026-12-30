import type { LodgingOption, TransportOption } from "./plan";

// 会話欄のカードを押したときに、ユーザーの発言として AI に送る言葉。声で「A にする」と言うのと同じ流れになる。
// 印（A・B や 1・2）と名前の両方を入れて、どれを選んだかを取り違えないようにする。

export function pickTransportText(option: TransportOption, mark: string): string {
  return `${mark} の「${option.label}」にする`;
}

export function pickLodgingText(option: LodgingOption, mark: number, day: number): string {
  return `${day} 日目の宿は、${mark} 番の「${option.name}」にする`;
}
