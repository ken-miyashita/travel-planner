// 地図の左に並べるポップアップ列の寸法の計算（画面に依存しない部分）

export const POPUP_FULL_HEIGHT = 168; // 余裕があるときの 1 枚の高さ
export const POPUP_MIN_HEIGHT = 76; // これより小さくはしない。足りなければスクロールにする
export const POPUP_GAP = 8;

export type PopupLayout = {
  height: number; // 1 枚の高さ
  contentHeight: number; // 全部並べたときの列の高さ
  maxScroll: number; // スクロールできる最大の量（0 ならスクロール不要）
};

// available: ポップアップ列に使える高さ。収まらなければ高さを縮め、最小でも収まらなければスクロールにする。
export function layoutPopups(count: number, available: number): PopupLayout {
  if (count <= 0) return { height: POPUP_FULL_HEIGHT, contentHeight: 0, maxScroll: 0 };
  const gaps = (count - 1) * POPUP_GAP;
  const fit = Math.floor((available - gaps) / count);
  const height = Math.max(POPUP_MIN_HEIGHT, Math.min(POPUP_FULL_HEIGHT, fit));
  const contentHeight = count * height + gaps;
  return { height, contentHeight, maxScroll: Math.max(0, contentHeight - available) };
}

export function clampScroll(offset: number, maxScroll: number): number {
  return Math.min(Math.max(offset, 0), maxScroll);
}

// 地図上の位置が上にあるものを先にする（吹き出しが交差しにくくなる）。位置が未定のものは最後。
export function sortByY<T extends { id: string }>(items: T[], yOf: (id: string) => number | undefined): T[] {
  return [...items].sort((a, b) => {
    const ya = yOf(a.id) ?? Number.POSITIVE_INFINITY;
    const yb = yOf(b.id) ?? Number.POSITIVE_INFINITY;
    if (ya !== yb) return ya < yb ? -1 : 1;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
}
