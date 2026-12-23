export const MAX_CLUSTER_TITLES = 3;

// クラスターのツールチップに出す地名を選ぶ。
// ロジック: 重複を除き、文字コード順（UTF-16 のコードユニット順。ロケールに依存しない）に並べて、
// 先頭から最大 3 つを選ぶ。中身が同じなら、いつも同じ 3 つになる（決定論的）。
export function pickClusterTitles(titles: string[]): string[] {
  return [...new Set(titles)].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)).slice(0, MAX_CLUSTER_TITLES);
}
