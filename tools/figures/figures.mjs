// 図の一覧。1 枚の図は、場面（page/main.tsx の scenes）を撮った画面に、部品の名前を付けたもの。
//
// labels の 1 つは、次の値を持つ。
// - side: 名前の箱を置く所。left・right は画面の外、map は画面の中（box で位置を決める）
// - name・code: docs/ui-components.md の「呼び名」と「コードの名前」
// - kind: common（共通）・phone（スマホだけ）・desktop（パソコンだけ）
// - find: 線の先を探す方法。書かなければ、code の名前の部品を画面から探す
//     { component, index }  その名前の部品の、index 番目
//     { selector }          CSS のセレクター
//     { lat, lng }          地図の上の位置
// - at: 見つけた枠の中の、線の先の位置（横, 縦。0〜1）。横の 0 と 1 は、文字に重ならないよう枠のすぐ外にする
// - shift: 名前の箱を上下にずらす量（px）。線がほかの部品を横切るときに使う
// - box: side が map のときの箱の位置。exit は線を出す横の位置、below は箱の下から線を出すか

const PHONE = { width: 412, height: 780, scale: 2, mobile: true }; // Pixel 6 の幅。高さは、アドレスバーなどを除いた見込み
const DESKTOP = { width: 1280, height: 800, scale: 1.5, mobile: false };

export const FIGURES = [
  {
    file: "parts-desktop",
    scene: "desktop",
    title: "パソコン: 地図画面",
    viewport: DESKTOP,
    labels: [
      { side: "left", name: "メニュー", code: "Menu", kind: "common", find: { selector: "[aria-label=メニュー]" }, at: [0.12, 0.5] },
      { side: "left", name: "プランカード", code: "PlanCard", kind: "desktop", at: [0.012, 0.03] },
      { side: "left", name: "プランの見出し", code: "PlanHeader", kind: "common", at: [0, 0.2] },
      { side: "left", name: "プラン切り替え", code: "PlanSwitcher", kind: "common", at: [0, 0.5] },
      { side: "left", name: "日ごとの要約", code: "PlanSummary", kind: "common", at: [0, 0.5] },
      { side: "left", name: "合計", code: "PlanTotals", kind: "common", at: [0, 0.5] },
      { side: "left", name: "詳しくボタン", code: "PlanDetailToggle", kind: "common", at: [0, 0.5] },
      { side: "left", name: "決定ボタン", code: "PlanStatusButton", kind: "common", at: [0.05, 0.5] },
      { side: "left", name: "ポップアップ", code: "PopupCard", kind: "desktop", at: [0.012, 0.1] },
      { side: "left", name: "場所の説明", code: "PlaceInfo", kind: "common", at: [0, 0.5] },
      { side: "map", name: "吹き出し線", code: "PopupLine", kind: "desktop", at: [0.55, 0.45], box: { x: 500, y: 583, exit: 14, below: false } },
      { side: "left", name: "ポップアップ列", code: "PopupLayer", kind: "desktop", find: { component: "PopupCard" }, at: [0.1, 1.2] },
      { side: "map", name: "まとめピン", code: "ClusteredMarkers", kind: "common", find: { selector: "[data-cluster]" }, at: [0.5, 0.92], box: { x: 312, y: 640, exit: 36, below: false } },
      { side: "left", name: "凡例", code: "RouteLegend", kind: "common", at: [0.02, 0.7] },
      { side: "right", name: "AI チャットボタン", code: "AiChatButton", kind: "common", at: [0.95, 0.5] },
      { side: "right", name: "AI パネル", code: "AiPanel", kind: "desktop", at: [1, 0.02] },
      { side: "right", name: "マイクボタン", code: "MicButton", kind: "common", at: [0.5, 0.93] },
      { side: "right", name: "スピーカーボタン", code: "SpeakerButton", kind: "common", at: [0.5, 0.93] },
      { side: "right", name: "最初からボタン", code: "ResetChatButton", kind: "common", at: [0.5, 0.93] },
      { side: "right", name: "話題欄", code: "TopicBar", kind: "common", at: [0.97, 0.5] },
      { side: "right", name: "会話欄", code: "ChatLog", kind: "common", at: [0.99, 0.45] },
      { side: "right", name: "交通案カード", code: "TransportOptionCard", kind: "common", find: { component: "TransportOptionCard", index: 1 }, at: [0.97, 0.5] },
      { side: "right", name: "入力欄", code: "ChatInput", kind: "common", at: [0.6, 0.5] },
      { side: "map", name: "ホバー表示", code: "HoverTooltip", kind: "desktop", find: { selector: "[role=tooltip]" }, at: [0.5, 0], box: { x: 500, y: 78, exit: 95, below: true } },
      { side: "map", name: "宿マーク", code: "LodgingMarker", kind: "common", at: [0.5, 0], box: { x: 250, y: 8, exit: 198, below: true } },
      { side: "map", name: "経路", code: "PlanRoute", kind: "common", find: { lat: 35.84, lng: 139.66 }, at: [0, 0], box: { x: 535, y: 20, exit: 262, below: true } },
      { side: "map", name: "出発地点マーク", code: "OriginMarker", kind: "common", at: [0.5, 1], box: { x: 535, y: 525, exit: 244, below: false } },
      { side: "right", name: "地図", code: "SavedPagesMap", kind: "common", find: { selector: "[data-map]" }, at: [0.93, 0.8] },
    ],
  },
  {
    file: "parts-phone-start",
    scene: "start",
    title: "スマホ: 開いたところ",
    viewport: PHONE,
    labels: [
      { side: "left", name: "メニュー", code: "Menu", kind: "common", find: { selector: "[aria-label=メニュー]" }, at: [0.12, 0.5] },
      { side: "left", name: "まとめピン", code: "ClusteredMarkers", kind: "common", find: { selector: "[data-cluster]" }, at: [0.08, 0.5] },
      { side: "right", name: "AI チャットボタン", code: "AiChatButton", kind: "common", at: [0.95, 0.5] },
      { side: "right", name: "地図", code: "SavedPagesMap", kind: "common", find: { selector: "[data-map]" }, at: [0.9, 0.16] },
      { side: "right", name: "ピン", code: "PageMarker", kind: "common", find: { selector: "[data-marker=\"36.75,139.6\"]" }, at: [0.5, 0.4] },
    ],
  },
  {
    file: "parts-phone-plan",
    scene: "plan",
    title: "スマホ: プランを見る",
    viewport: PHONE,
    labels: [
      { side: "left", name: "メニュー", code: "Menu", kind: "common", find: { selector: "[aria-label=メニュー]" }, at: [0.12, 0.5] },
      { side: "left", name: "宿マーク", code: "LodgingMarker", kind: "common", at: [0, 0.5] },
      { side: "left", name: "凡例", code: "RouteLegend", kind: "common", at: [0.03, 0.5] },
      { side: "left", name: "下のシート", code: "BottomSheet", kind: "phone", at: [0.03, 0.03] },
      { side: "left", name: "プランの見出し", code: "PlanHeader", kind: "common", at: [0, 0.1] },
      { side: "left", name: "プラン切り替え", code: "PlanSwitcher", kind: "common", at: [0, 0.5] },
      { side: "left", name: "日ごとの要約", code: "PlanSummary", kind: "common", at: [0, 0.5] },
      { side: "left", name: "合計", code: "PlanTotals", kind: "common", at: [0, 0.5] },
      { side: "left", name: "決定ボタン", code: "PlanStatusButton", kind: "common", at: [0.05, 0.5] },
      { side: "right", name: "AI チャットボタン", code: "AiChatButton", kind: "common", at: [0.95, 0.5] },
      { side: "right", name: "地図", code: "SavedPagesMap", kind: "common", find: { selector: "[data-map]" }, at: [0.95, 0.15] },
      { side: "right", name: "ピン", code: "PageMarker", kind: "common", find: { selector: "[data-marker=\"36.35,138.6\"]" }, at: [0.5, 0.4] },
      { side: "right", name: "経路", code: "PlanRoute", kind: "common", find: { lat: 35.84, lng: 139.66 }, at: [0, 0] },
      { side: "right", name: "出発地点マーク", code: "OriginMarker", kind: "common", at: [1, 0.5] },
      { side: "right", name: "つまみ", code: "SheetHandle", kind: "phone", at: [0.55, 0.5], shift: -34 },
      { side: "right", name: "プランの状態の印", code: "PlanStatusBadge", kind: "common", at: [0.92, 0.1], shift: -8 },
      { side: "right", name: "旅行を閉じるボタン", code: "CloseTripButton", kind: "common", at: [0.5, 0.93] },
      { side: "right", name: "プランのシート", code: "PlanSheet", kind: "phone", find: { selector: "section" }, at: [0.985, 0.6] },
      { side: "right", name: "詳しくボタン", code: "PlanDetailToggle", kind: "common", at: [1, 0.5] },
    ],
  },
  {
    file: "parts-phone-detail",
    scene: "detail",
    title: "スマホ: プランを詳しく見る",
    viewport: PHONE,
    labels: [
      { side: "left", name: "下のシート", code: "BottomSheet", kind: "phone", at: [0.02, 0.03] },
      { side: "left", name: "プランの見出し", code: "PlanHeader", kind: "common", at: [0, 0.1] },
      { side: "left", name: "プラン詳細", code: "PlanDetail", kind: "common", at: [0, 0.5] },
      { side: "left", name: "合計", code: "PlanTotals", kind: "common", at: [0, 0.5] },
      { side: "right", name: "つまみ", code: "SheetHandle", kind: "phone", at: [0.55, 0.5] },
      { side: "right", name: "プランのシート", code: "PlanSheet", kind: "phone", find: { selector: "section" }, at: [0.985, 0.6] },
      { side: "right", name: "たたむボタン", code: "PlanDetailToggle", kind: "common", at: [1, 0.5] },
      { side: "right", name: "決定ボタン", code: "PlanStatusButton", kind: "common", at: [0.95, 0.5] },
    ],
  },
  {
    file: "parts-phone-place",
    scene: "pin",
    title: "スマホ: ピンを押したところ",
    viewport: PHONE,
    labels: [
      { side: "left", name: "ピン（選んだ状態）", code: "PageMarker", kind: "common", find: { selector: "[data-marker=\"36.1408,137.2522\"]" }, at: [0.5, 0.12] },
      { side: "left", name: "シートのタブ", code: "SheetTabs", kind: "phone", at: [0.05, 0.5] },
      { side: "left", name: "場所の説明", code: "PlaceInfo", kind: "common", at: [0, 0.5] },
      { side: "right", name: "つまみ", code: "SheetHandle", kind: "phone", at: [0.55, 0.5] },
      { side: "right", name: "場所を閉じるボタン", code: "ClosePlaceButton", kind: "common", at: [0.5, 0.93] },
      { side: "right", name: "場所のシート", code: "PlaceSheet", kind: "phone", find: { selector: "section" }, at: [0.985, 0.93] },
    ],
  },
  {
    file: "parts-phone-chat",
    scene: "chat",
    title: "スマホ: AI と話す",
    viewport: PHONE,
    labels: [
      { side: "left", name: "宿マーク", code: "LodgingMarker", kind: "common", find: { component: "LodgingMarker", index: 1 }, at: [0, 0.5] },
      { side: "left", name: "AI シート", code: "AiSheet", kind: "phone", at: [0.01, 0.3] },
      { side: "left", name: "シートのタブ", code: "SheetTabs", kind: "phone", at: [0.05, 0.5] },
      { side: "left", name: "話題欄", code: "TopicBar", kind: "common", at: [0, 0.7] },
      { side: "left", name: "会話欄", code: "ChatLog", kind: "common", at: [0, 0.96] },
      { side: "left", name: "宿の候補カード", code: "LodgingOptionCard", kind: "common", at: [0, 0.7] },
      { side: "left", name: "入力欄", code: "ChatInput", kind: "common", at: [0.05, 0.5] },
      { side: "right", name: "宿の候補マーク", code: "LodgingCandidateMarker", kind: "common", find: { component: "LodgingCandidateMarker", index: 1 }, at: [1, 0.5] },
      { side: "right", name: "つまみ", code: "SheetHandle", kind: "phone", at: [0.55, 0.5] },
      { side: "right", name: "マイクの印", code: "MicOnMark", kind: "phone", at: [1, 0.5] },
      { side: "right", name: "AI シートを閉じるボタン", code: "CloseAiSheetButton", kind: "phone", at: [0.5, 0.93] },
      { side: "right", name: "マイクボタン", code: "MicButton", kind: "common", at: [0.5, 0.93] },
      { side: "right", name: "スピーカーボタン", code: "SpeakerButton", kind: "common", at: [0.5, 0.93] },
      { side: "right", name: "最初からボタン", code: "ResetChatButton", kind: "common", at: [0.5, 0.93] },
    ],
  },
  {
    file: "parts-list",
    scene: "list",
    title: "Web ページ一覧",
    viewport: PHONE,
    labels: [
      { side: "right", name: "タグ付けボタン", code: "TagPagesButton", kind: "common", find: { selector: "button" }, at: [1, 0.5] },
    ],
  },
  {
    file: "parts-edit",
    scene: "edit",
    title: "編集画面",
    viewport: { ...PHONE, height: 900 },
    labels: [
      { side: "left", name: "登録・編集フォーム", code: "SavedPageForm", kind: "common", at: [0, 0.3] },
      { side: "right", name: "タグ欄", code: "TagField", kind: "common", at: [0.95, 0.3] },
      { side: "right", name: "削除ボタン", code: "DeletePageButton", kind: "common", at: [1, 0.5] },
    ],
  },
  {
    file: "parts-trips",
    scene: "trips",
    title: "旅行一覧画面",
    viewport: PHONE,
    labels: [
      { side: "left", name: "旅行一覧画面の旅行", code: "TripItem", kind: "common", at: [0, 0.3] },
      { side: "left", name: "プラン詳細", code: "PlanDetail", kind: "common", at: [0, 0.5] },
      { side: "right", name: "旅行の状態の印", code: "TripStatusBadge", kind: "common", at: [0.8, 0.05], shift: -70 },
      { side: "right", name: "旅行の削除ボタン", code: "DeleteTripButton", kind: "common", at: [1, 0.5] },
      { side: "right", name: "プランの状態の印", code: "PlanStatusBadge", kind: "common", at: [1, 0.5] },
    ],
  },
  {
    file: "parts-settings",
    scene: "settings",
    title: "設定画面",
    viewport: PHONE,
    labels: [
      { side: "left", name: "自宅の欄", code: "HomeForm", kind: "common", at: [0, 0.5] },
      { side: "left", name: "iPad・iPhone の共有の手順", code: "IosShareGuide", kind: "common", at: [0, 0.5] },
      { side: "right", name: "ダイアログボタン", code: "DialogButton", kind: "common", at: [0.9, 0.5] },
    ],
  },
];
