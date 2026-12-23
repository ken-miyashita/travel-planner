// ポップアップ列のアニメーションの計算（画面に依存しない部分）

export const FADE_MS = 300; // フェードイン・フェードアウトにかける時間
export const MOVE_MS = 300; // 並べ直し（移動・大きさの変化）にかける時間のめやす
export const RESIZE_SETTLE_MS = 500; // ウインドウの大きさが変わってから、新しいレイアウトにするまでの待ち時間
export const EASE_TAU_MS = 70; // 目標に近づく速さ（小さいほど速い）。MOVE_MS ほどでほぼ到着する

// 今の値を、dt ミリ秒ぶんだけ目標に近づける（指数的に近づくので、動き出しも止まり際もなめらか）。
// 差が eps より小さくなったら目標にぴたりと合わせる。
export function easeToward(current: number, target: number, dt: number, eps = 0.5): number {
  const diff = target - current;
  if (Math.abs(diff) <= eps) return target;
  const k = 1 - Math.exp(-Math.max(0, dt) / EASE_TAU_MS);
  return current + diff * k;
}

export type ExitingItem<T> = { item: T; index: number };

// 並べる対象 items に、消えている途中のもの（元の位置 index つき）を元の位置にはさみ込む。
// フェードアウトが終わるまで、消えるものの場所を空けておくために使う。
export function withExiting<T extends { id: string }>(
  items: T[],
  exiting: ExitingItem<T>[],
): { item: T; exiting: boolean }[] {
  const ids = new Set(items.map((i) => i.id));
  const rows = items.map((item) => ({ item, exiting: false }));
  const sorted = exiting.filter((e) => !ids.has(e.item.id)).sort((a, b) => a.index - b.index);
  for (const e of sorted) {
    rows.splice(Math.min(e.index, rows.length), 0, { item: e.item, exiting: true });
  }
  return rows;
}
