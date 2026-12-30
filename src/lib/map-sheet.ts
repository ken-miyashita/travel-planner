// スマホの下のシートの決まり（docs/plan-develop-smartphone.md の段階 1・2）。画面の部品は src/app/map-phone/ にある。

export type SheetTab = "plan" | "places" | "ai";
export type SheetSize = "small" | "medium" | "large";
export type SheetHeights = Record<SheetSize, number>;

export const HANDLE_HEIGHT = 28; // つまみ
export const TABS_HEIGHT = 45; // シートのタブ（中身が 2 つ以上あるときだけ出す）
const PEEK_HEIGHT = 72; // 「小」で見せる中身の高さ（プランの見出しが入る）
const TOP_SPACE = 68; // 「大」のとき、上のメニューと AI チャットボタンのために空ける高さ

// いま中身があるタブ。並べる順
export function availableTabs(hasTrip: boolean, placeCount: number, aiOpen = false): SheetTab[] {
  return [
    ...(hasTrip ? (["plan"] as const) : []),
    ...(placeCount > 0 ? (["places"] as const) : []),
    ...(aiOpen ? (["ai"] as const) : []),
  ];
}

// タブの行を出すか。AI シートは、閉じるボタンもタブの行に置くので、1 つだけでも出す
export function showsTabs(tabs: SheetTab[]): boolean {
  return tabs.length > 1 || tabs[0] === "ai";
}

// 画面の操作で、ピンを選んだ・旅行を開いたとき: そのタブに切り替える。
// AI と話している途中なら AI のまま（ピンを押すのは、AI に場所を渡す操作でもある）
export function openTab(recent: SheetTab[], tab: "plan" | "places"): SheetTab[] {
  return recent[0] === "ai" ? recent : touchTab(recent, tab);
}

// タブは「最近見た順」で覚え、先頭を出す。人がタブを選んだとき・ピンを押したとき・旅行を開いたときに、先頭に移す
export function touchTab(recent: SheetTab[], tab: SheetTab): SheetTab[] {
  return recent[0] === tab ? recent : [tab, ...recent.filter((t) => t !== tab)];
}

// 中身がなくなったタブを外す。見ていたタブがなくなれば、直前に見ていたタブが先頭になる。
// 中身が増えただけでは先頭を変えない（AI が場所を選んだり旅行を変えたりしても、見ているタブのまま）。
// 変わらなければ同じ配列を返す
export function settleTabs(recent: SheetTab[], available: SheetTab[]): SheetTab[] {
  const kept = recent.filter((t) => available.includes(t));
  if (kept.length === 0 && available.length > 0) return [available[0]];
  return kept.length === recent.length ? recent : kept;
}

// 3 段階の高さ。contentHeight は中身に必要な高さ（まだ測っていなければ null）。
// 「中」は画面の半分弱までで、中身が少なければ（ピンを 1 つだけ押したときなど）低くして、地図を広く残す
export function sheetHeights(viewportHeight: number, tabCount: number, contentHeight: number | null): SheetHeights {
  const frame = HANDLE_HEIGHT + (tabCount > 1 ? TABS_HEIGHT : 0);
  const large = Math.max(0, viewportHeight - TOP_SPACE);
  const mediumMax = Math.min(large, Math.max(viewportHeight * 0.45, Math.min(324, viewportHeight * 0.5)));
  const medium = Math.round(Math.min(mediumMax, contentHeight === null ? mediumMax : frame + contentHeight));
  const small = Math.min(medium, frame + PEEK_HEIGHT);
  return { small, medium, large };
}

const AI_HALF_MIN = 320; // AI シートの「半分」で、会話欄がなくならない高さ

// AI シートの高さ。「半分」（中）と「全画面」（大）だけで、「小」はない。中身の量では変えない。
// 横にしたスマホのように低い画面では、半分だと会話欄が入らないので、「半分」も「全画面」と同じになる
export function aiSheetHeights(viewportHeight: number): SheetHeights {
  const large = Math.max(0, viewportHeight - TOP_SPACE);
  const medium = Math.round(Math.min(large, Math.max(viewportHeight * 0.5, AI_HALF_MIN)));
  return { small: medium, medium, large };
}

const KEYBOARD_MIN = 100; // 見えている範囲がこれより縮んだら、キーボードが出ているとみなす
const KEYBOARD_COMPACT = 260; // キーボードの上がこれより低ければ、会話欄と入力欄だけにする

export type KeyboardArea = { bottom: number; height: number; compact: boolean };

// キーボードが出ているときに、AI シートを置く場所（画面の下からの位置と高さ）。出ていなければ null。
// Android の Chrome も iPhone も、キーボードは画面の大きさ（innerHeight）を変えずに、見えている範囲（visualViewport）を縮め、
// 入力欄が見えるように見えている範囲をずらすことがある。どこにずれていても、見えている範囲にぴったり重ねる
export function keyboardArea(viewportHeight: number, visible: { height: number; offsetTop: number; scale: number }): KeyboardArea | null {
  // 指で画面を拡大しているときも縮むので、区別する
  if (Math.abs(visible.scale - 1) > 0.01 || viewportHeight - visible.height < KEYBOARD_MIN) return null;
  return {
    bottom: Math.round(viewportHeight - visible.offsetTop - visible.height),
    height: Math.round(visible.height),
    compact: visible.height < KEYBOARD_COMPACT,
  };
}

// つまみを離したとき: 一番近い大きさにする
export function snapSize(height: number, heights: SheetHeights): SheetSize {
  const sizes: SheetSize[] = ["medium", "small", "large"]; // 同じ近さなら「中」
  return sizes.reduce((best, s) => (Math.abs(heights[s] - height) < Math.abs(heights[best] - height) ? s : best));
}

// つまみを押したとき: 小 → 中 → 大 → 中
export function nextSize(size: SheetSize): SheetSize {
  return size === "medium" ? "large" : "medium";
}

// 地図の下端を、画面の下からどれだけ上げるか。Google のロゴと利用規約がシートに隠れないよう、地図をシートの上端までにする。
// 「大」では地図を縮めず、「中」のときの大きさのまま上に重ねる。
// つまみを下げている間は、シートの下に地図が見えるように、一緒に下げる
export function mapBottomInset(size: SheetSize, heights: SheetHeights, dragHeight: number | null): number {
  const settled = size === "small" ? heights.small : heights.medium;
  return dragHeight === null ? settled : Math.min(settled, dragHeight);
}
