// 都道府県と同じ名前の市があり、「市」を省くとどちらを指すか分からなくなる名前。
// 「京都」はふつう京都市を指すので、入れない。
const PREFECTURE_NAMES = new Set(
  (
    "青森 秋田 山形 福島 栃木 千葉 新潟 富山 福井 山梨 長野 岐阜 静岡 大阪 奈良 和歌山 " +
    "鳥取 岡山 広島 山口 徳島 高知 福岡 佐賀 長崎 熊本 大分 宮崎 鹿児島 沖縄"
  ).split(" "),
);

// name が「市」「町」「村」で終わり、それを除くと base になるか（「金沢市」と「金沢」）。
// 「区」は、横浜市の「金沢区」と「金沢」のように別の場所のことが多いので、同じとはみなさない。
function isSuffixed(name: string, base: string): boolean {
  return base.length >= 2 && !PREFECTURE_NAMES.has(base) && ["市", "町", "村"].some((suffix) => name === base + suffix);
}

// 保存済みの地名（knownPlaces）に、「市」「町」「村」の有無だけが違うものがあれば、その表記を返す。なければそのまま返す。
// 「府中市」と「府中町」のように、付いている字が違うものは別の場所として扱う。
export function matchKnownPlace(name: string, knownPlaces: string[]): string {
  if (knownPlaces.includes(name)) return name;
  return knownPlaces.find((known) => isSuffixed(name, known) || isSuffixed(known, name)) ?? name;
}
