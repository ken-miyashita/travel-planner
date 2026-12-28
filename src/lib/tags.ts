// 保存したページに付けるタグ（季節・楽しみ方）の決まり。docs/plan-develop-tags.md
// 地名は「関連地名」（related_places）に入れ、タグには入れない。

export const SEASON_TAGS = ["春", "夏", "秋", "冬", "通年"] as const;
export type SeasonTag = (typeof SEASON_TAGS)[number];

const ALL_YEAR: SeasonTag = "通年";

// 楽しみ方のタグの、最初の一覧。使ううちに増えた分は、保存したページのタグから集める（knownTags）
export const ACTIVITY_TAGS = [
  "温泉",
  "ハイキング",
  "紅葉",
  "花",
  "雪景色",
  "海",
  "絶景",
  "夜景",
  "寺社",
  "歴史",
  "街歩き",
  "美術館",
  "グルメ",
  "体験",
] as const;

// AI が付けるときの決まり。人が編集するときは、個数も長さも制限しない
export const MAX_AI_ACTIVITY_TAGS = 3;
export const MAX_NEW_TAG_LENGTH = 10;

// 全角・半角、大文字・小文字、空白の違いを無視して比べるための形
function tagKey(tag: string) {
  return tag.normalize("NFKC").toLowerCase().replace(/\s+/g, "");
}

// 今あるタグの一覧。季節、最初の楽しみ方、使っているうちに増えたタグの順
export function knownTags(usedTags: string[]): string[] {
  const byKey = new Map<string, string>();
  for (const tag of [...SEASON_TAGS, ...ACTIVITY_TAGS, ...usedTags]) {
    const key = tagKey(tag);
    if (key && !byKey.has(key)) byKey.set(key, tag.trim());
  }
  return [...byKey.values()];
}

// 今あるタグに同じものがあればその書き方にそろえ、重複を除く
export function alignTags(tags: string[], known: string[]): string[] {
  const byKey = new Map(known.map((t) => [tagKey(t), t]));
  const result = new Map<string, string>();
  for (const tag of tags) {
    const key = tagKey(tag);
    if (key && !result.has(key)) result.set(key, byKey.get(key) ?? tag.trim());
  }
  return [...result.values()];
}

export type AiTagChoice = {
  seasons: SeasonTag[];
  tags: string[]; // 今あるタグから選んだもの
  new_tag: string; // 新しく作りたいタグ。なければ空文字
};

function pickSeasons(seasons: SeasonTag[]): SeasonTag[] {
  const specific = SEASON_TAGS.filter((s) => s !== ALL_YEAR && seasons.includes(s));
  if (specific.length >= 3) return [ALL_YEAR];
  if (specific.length > 0) return specific;
  return seasons.includes(ALL_YEAR) ? [ALL_YEAR] : [];
}

// AI の選んだタグを、決まりに合わせて整える。AI の答えはページの本文に左右されるので、そのまま信じない。
export function cleanAiTags(choice: AiTagChoice, known: string[], placeNames: string[]): string[] {
  const knownKeys = new Set(known.map(tagKey));
  const seasonKeys = new Set<string>(SEASON_TAGS.map(tagKey));
  const placeKeys = new Set(placeNames.map(tagKey));

  const candidates = choice.tags.filter((t) => knownKeys.has(tagKey(t)));
  const newTag = choice.new_tag.trim();
  const newKey = tagKey(newTag);
  const usable =
    knownKeys.has(newKey) ||
    ([...newTag].length <= MAX_NEW_TAG_LENGTH && !placeKeys.has(newKey) && /^[\p{L}\p{N}ー・]+$/u.test(newTag));
  if (newKey && usable) candidates.push(newTag);

  const activities = alignTags(candidates, known)
    .filter((t) => !seasonKeys.has(tagKey(t)))
    .slice(0, MAX_AI_ACTIVITY_TAGS);
  return [...pickSeasons(choice.seasons), ...activities];
}

// 編集画面で人が決めたタグ。編集を始めたときから変わっていなければ null（タグには触らない）。
// 変わっていないのに書き込むと、まだタグを付けていないページが「合うタグがなかった」ことになったり、
// 編集している間に AI が付けたタグを消したりしてしまう。
export function editedTags(before: string[], after: string[], known: string[]): string[] | null {
  const next = alignTags(after, known);
  const keys = new Set(next.map(tagKey));
  const same = keys.size === new Set(before.map(tagKey)).size && before.every((t) => keys.has(tagKey(t)));
  return same ? null : next;
}
