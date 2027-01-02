# 画面の部品の名前

画面の部品を、会話・ドキュメント・プルリクエスト・コードで同じ名前で呼ぶための表。「呼び名」は説明文で使い、「コードの名前」はコンポーネントや型の名前に使う。部品を足したり名前を変えたりしたら、この表も直す。

部品は、中身と配置に分ける。中身（プランの要約、場所の説明など）は枠を持たず、`src/app/` に置く。配置（中身をどこにどう置くか）は、パソコン用を `src/app/map-desktop/`、スマホ用（幅 768px 未満か、高さ 500px 未満の画面）を `src/app/map-phone/` に置く。下の表の「左の列」・プランカード・ポップアップ列・ポップアップ・吹き出し線・ホバー表示・AI パネルの枠はパソコンだけ、「スマホの下のシート」の部品はスマホだけで、ほかは共通。

画面には、どちらか片方の配置だけを描く。配置の部品は、保存や AI の呼び出しを直接せず、`PlansProvider`・`ChatProvider` などの操作を呼ぶだけにする。

同じ中身を、画面によって次の部品に入れる。

| 中身（共通） | パソコン | スマホ |
|---|---|---|
| プラン | プランカード `PlanCard` | プランのシート `PlanSheet` |
| 場所の説明 | ポップアップ `PopupCard`（ポップアップ列に並べる） | 場所のシート `PlaceSheet` |
| AI との会話 | AI パネル `AiPanel` | AI シート `AiSheet` |

図は `docs/figures/` の PNG。アプリの本物の部品を動かして撮った画面に、この表の名前を付けている。ふだん出ていない部品（比較表・列のスクロールボタン・確認のダイアログなど）は、図にはなく、表だけにある。地図だけは概略図で、場所・時間・金額は例。スマホの図は幅 412px（Pixel 6）。枠の色は、黒が共通、紫がスマホだけ、青がパソコンだけ。部品を足したり、名前や見た目を変えたりしたら、図も直す。

## 地図画面（地図は `src/app/(map)/page.tsx` の `Home`、上に重ねる部品は `src/app/(map)/layout.tsx` の `MapLayout`）

トップの画面。ウインドウいっぱいの地図の上に、ほかの部品を重ねる。

### パソコン

![パソコンの地図画面。左にプランカードとポップアップ列、右に AI パネル](figures/parts-desktop.png)

### スマホ

開いたところ:

![スマホで開いたところ。メニュー・AI チャットボタン・地図・ピン・まとめピン](figures/parts-phone-start.png)

プランを見る:

![スマホでプランを見る。上に地図と経路、下にプランのシート](figures/parts-phone-plan.png)

### 部品

| 呼び名 | コードの名前 | 何か |
|---|---|---|
| メニュー | `Menu` | 左上のハンバーガーメニュー。Web ページ登録・Web ページ一覧・新規の旅行・旅行一覧・設定 |
| 地図 | `SavedPagesMap` | ウインドウいっぱいの地図 |
| ピン | `PageMarker` | 保存した 1 つの場所を表すピン。押すと選んだ状態（赤）になる |
| まとめピン | `ClusteredMarkers` | 地図を縮小したとき、近くのピンを件数付きで 1 つにまとめたもの |
| ホバー表示 | `HoverTooltip`（`src/app/map-desktop/hover-tooltip.tsx`） | ピンにマウスを乗せたときに出る小さな表示 |
| ポップアップ | `PopupCard`（`src/app/map-desktop/popup-layer.tsx`） | 選んだピンの、場所の説明を入れる枠。画面の左に出て、吹き出し線でピンと結ぶ |
| 場所の説明 | `PlaceInfo`（`src/app/place-content.tsx`） | 地名・保存したページの件数・タグ・概要ページへのリンク |
| 場所を閉じるボタン | `ClosePlaceButton`（同上） | 場所の説明の右上の X。その場所の選択を外す |
| 吹き出し線 | `PopupLine`（`src/app/map-desktop/popup-layer.tsx`） | ポップアップとピンを結ぶ線 |
| ポップアップ列 | `PopupLayer`（`src/app/map-desktop/popup-layer.tsx`） | 左の列の、プランカードの下にポップアップを縦に並べる場所。上下の矢印でスクロールする |
| 列のスクロールボタン | `ScrollButton`（同上） | ポップアップ列に収まらないときに出る、上下の矢印 |
| 左の列 | （`COLUMN_*`。`src/app/map-desktop/popup-layer.tsx`） | 画面の左の縦の列。上にプランカード、その下にポップアップ列を並べる |
| プランカード | `PlanCard`（`src/app/map-desktop/plan-card.tsx`） | 左の列の一番上に出す、開いている旅行と、地図に出しているプランを 1 枚にまとめたもの。旅行とプランの名前・状態・日ごとの要約・合計を出す。下書きや、プランがまだない旅行でも出す |
| プランの見出し | `PlanHeader`（`src/app/plan-content.tsx`） | プランカードとプランのシートの一番上の、旅行の名前・プラン切り替え・状態・閉じるボタンの行 |
| 旅行を閉じるボタン | `CloseTripButton`（同上） | プランカードの右上の X。開いている旅行を閉じる |
| 決定ボタン | `PlanStatusButton`（`src/app/plan-content.tsx`） | プランカードの下の「決定にする」「検討中に戻す」。AI を通さずに保存する |
| プラン切り替え | `PlanSwitcher`（同上） | プランカードの上部のドロップダウンメニュー。同じ旅行のプランを切り替える |
| 日ごとの要約 | `PlanSummary`（同上） | 1 日 1 行の予定 |
| 合計 | `PlanTotals`（同上） | 合計の移動時間と費用の目安 |
| 詳しくボタン・たたむボタン | `PlanDetailToggle`（同上） | プラン詳細を開く・閉じる |
| プランの状態の印 | `PlanStatusBadge`（同上） | 検討中・決定 |
| 旅行の状態の印 | `TripStatusBadge`（同上） | 計画中・行った。旅行一覧で使う |
| プラン詳細 | `PlanDetail`（同上） | プランカードの「詳しく」で開き、「たたむ」で閉じる、プランの中身。カードの中でスクロールする。経路が見つからず直線で描いている区間には「線は直線」と出す |
| AI チャットボタン | `AiChatButton`（`src/app/chat-content.tsx`） | 右上の「AI チャット」ボタン。押すと AI パネルが開く・閉じる。スマホでは AI シートを開き、開いている間は隠れる |

## スマホの下のシート（`src/app/map-phone/`）

プランを詳しく見る（プランのシートの「大」）:

![プランのシートを広げて、プラン詳細を出したところ](figures/parts-phone-detail.png)

ピンを押したところ（場所のシート）:

![ピンを押して、場所のシートを出したところ](figures/parts-phone-place.png)

AI と話す（AI シート）:

![AI シートで、宿の候補カードを出したところ](figures/parts-phone-chat.png)

狭い画面で、左の列と AI パネルの代わりに画面の下から出す。大きさやタブの決まりは `src/lib/map-sheet.ts`。

| 呼び名 | コードの名前 | 何か |
|---|---|---|
| 下のシート | `BottomSheet`（`bottom-sheet.tsx`） | 下から引き出す枠。小・中・大の大きさを持ち、中身は知らない |
| つまみ | `SheetHandle`（同上） | 下のシートの上端。上下に動かすか、押すかして、大きさを変える |
| 地図のシート | `MapSheet`（`map-sheet.tsx`。状態は `useMapSheet`） | 下のシートに、プランのシート・場所のシート・AI シートのどれかを出す |
| シートのタブ | `SheetTabs`（`map-sheet.tsx`） | 「プラン」「場所」「AI」を切り替える。中身が 2 つ以上あるときと、AI シートを開いているときに出す |
| プランのシート | `PlanSheet`（同上） | プランカードと同じ中身。「大」ではプラン詳細を出す |
| 場所のシート | `PlaceSheet`（同上） | 選んだ場所の説明を、新しく選んだ順に縦に並べる |
| AI シート | `AiSheet`（`ai-sheet.tsx`） | AI との会話。上から、話題欄とマイクなどのボタン・会話欄・入力欄。中身の部品は AI パネルと同じ |
| AI シートを閉じるボタン | `CloseAiSheetButton`（同上） | シートのタブの右の X。マイクと読み上げを止める。会話は残る |
| マイクの印 | `MicOnMark`（同上） | 「AI」タブの赤い印。マイクがオンの間、ほかのタブを見ていても出す |

## AI パネル（`AiPanel`）

右上の「AI チャット」ボタンで画面の右に開く場所。画面の上では「AI チャット」と出しているが、説明文では「AI パネル」と呼ぶ。上から順に、次の部品が並ぶ。パネルの見出しより下の部品は、スマホの AI シートでも同じものを使う。

| 呼び名 | コードの名前 | 何か |
|---|---|---|
| AI パネル | `AiPanel`（`src/app/map-desktop/ai-panel.tsx`） | 右に開く場所の全体。枠と並べ方だけを持つ |
| パネルの見出し | （`AiPanel` の中） | 一番上の「AI チャット」の見出しと、マイク・スピーカー・最初から のボタン |
| マイクボタン | `MicButton`（`src/app/chat-content.tsx`） | 聞き取りのオン・オフ |
| スピーカーボタン | `SpeakerButton`（同上） | 読み上げのオン・オフ |
| 最初からボタン | `ResetChatButton`（同上） | 会話を消す。旅行は開いたまま |
| 話題欄 | `TopicBar`（同上） | 地図で選んだ場所（話題）を並べる欄。押すと話題から外す |
| 会話欄 | `ChatLog`（同上） | AI との会話が流れる欄 |
| 会話の区切り | `ChatDivider`（同上。データは `ChatNote`） | 旅行を開いた・閉じたところに入る線と説明。閉じた区切りより前の会話を、AI は覚えていない |
| 最初の言葉 | `newTripGreeting`（`src/lib/chat-notes.ts`） | 「新規の旅行」を押したときに、AI パネルが話しかける決まった文 |
| 発言 | `MessageBubble`（`src/app/message-bubble.tsx`） | 会話欄の中の、1 つ 1 つの発言 |
| 聞き取り中の印 | `HearingBubble`（同上） | 声を録音している間と、文字になるのを待っている間に出す、動く「…」。途中の文字を出せない iPad・iPhone でだけ出る |
| 会話欄の部品 | `ChatWidgetView`（`src/app/plan-chat-widgets.tsx`。データは `ChatWidget`） | AI の返答のすぐ下に出す、交通案カード・比較表・旅行一覧・宿の候補カードのどれか |
| 交通案カード | `TransportOptionCard`（`src/app/plan-chat-widgets.tsx`） | 会話欄に出す、交通手段の案。一番新しい返答のものは、押すと選べる |
| 比較表 | `PlanComparisonTable` | 会話欄に出す、プランを比べる表。旅行をまたぐときは見出しに旅行の名前も出す |
| 旅行一覧 | `TripList` | 会話欄に出す、保存した旅行の一覧 |
| 宿の候補カード | `LodgingOptionCard`（`src/app/plan-chat-widgets.tsx`。データは `LodgingOption`） | 会話欄に出す、泊まる地域のまわりの宿の候補 1 つ。番号・名前・評価・Google マップへのリンク。番号は地図の宿の候補マークと同じ。一番新しい返答のものには「この宿にする」が付く |
| 入力欄 | `ChatInput`（`src/app/chat-content.tsx`） | 一番下の、文字を打って送る欄。ボタンは「送信」で、返答を作っている間と読み上げが終わるまでは「止める」に変わる |

## 地図の上のプランの表示

| 呼び名 | コードの名前 | 何か |
|---|---|---|
| 経路 | `PlanRoute`（`src/app/plan-route.tsx`） | 1 つのプランの経路の線。色は日ごと、線の形は交通手段 |
| 出発地点マーク | `OriginMarker` | プランの出発地点（ふつうは自宅）のしるし |
| 宿マーク | `LodgingMarker` | 泊まる場所のしるし。宿を選んでいれば宿の位置、まだなら泊まる地域の位置に出す |
| 宿の候補マーク | `LodgingCandidateMarker`（データは `lodgingCandidates`。`PlansProvider`） | 宿の候補カードと同じ番号を付けた、候補の宿の位置のしるし。候補を探したプランを地図に出しているときだけ出し、宿を選ぶと消える |
| 凡例 | `RouteLegend` | 地図の下の、左の列のすぐ右（スマホでは下のシートのすぐ上）に出す、経路の色と線の形の説明。電車の線を Transitous で描いているときは、出典（Transitous と OpenStreetMap）のリンクも出す |

## 登録画面・一覧画面・編集画面

Web ページ一覧:

![Web ページ一覧の画面。上にタグ付けボタン](figures/parts-list.png)

編集画面:

![編集画面。登録・編集フォーム、タグ欄、削除ボタン](figures/parts-edit.png)

| 呼び名 | コードの名前 | 何か |
|---|---|---|
| 登録・編集フォーム | `SavedPageForm`（`src/app/saved-page-form.tsx`） | URL・地名・関連地名・コメントを入れるフォーム。登録画面と編集画面で共通。Android の「共有」から開くと、URL が入っている |
| タグ付けボタン | `TagPagesButton`（`src/app/list/tag-pages-button.tsx`） | 一覧画面の上に出す「タグを付ける（残り ◯ 件）」のボタン。まだタグを付けていないページがあるときだけ出す |
| 削除ボタン | `DeletePageButton`（`src/app/delete-page-button.tsx`） | 編集画面の下の「削除」ボタン。削除している間は「削除中…」に変わって押せなくなる |
| タグ欄 | `TagField`（`src/app/tag-field.tsx`） | 編集画面の、タグを選ぶ欄。季節も楽しみ方も区別せずに並べ、新しいタグも入力できる |

## 旅行一覧画面（`src/app/trips/page.tsx`）

![旅行一覧画面。旅行ごとにプランが並び、1 つはプラン詳細を開いている](figures/parts-trips.png)

メニューの「旅行一覧」で開く画面。

| 呼び名 | コードの名前 | 何か |
|---|---|---|
| 旅行一覧画面の旅行 | `TripItem`（`src/app/trips/trip-list.tsx`） | 旅行 1 つ分。名前・状態・出発地点と、プランの一覧、「検討」「削除」のボタン。プランの「詳しく」でプラン詳細が開く |
| 旅行の削除ボタン | `DeleteTripButton`（同上） | 「削除」のボタンと、押すと開く確認のダイアログ。「削除する」で旅行とプランを消す |

## 設定画面（`src/app/settings/page.tsx`）

![設定画面。自宅の欄、iPad・iPhone の共有の手順、パスワード変更・ログアウトのダイアログボタン](figures/parts-settings.png)

| 呼び名 | コードの名前 | 何か |
|---|---|---|
| 自宅の欄 | `HomeForm`（`src/app/settings/home/home-form.tsx`） | 自宅（最寄り駅か市区町村）を登録する欄 |
| ダイアログボタン | `DialogButton`（`src/app/settings/dialog.tsx`） | パスワード変更とログアウトのダイアログを開くボタン |
| iPad・iPhone の共有の手順 | `IosShareGuide`（`src/app/settings/ios-share-guide.tsx`） | 「ショートカット」アプリで、共有から登録画面を開くショートカットを作る手順 |

## データの名前

| 呼び名 | コードの名前 | 何か |
|---|---|---|
| 保存したページ | `SavedPage` | 保存した 1 つの Web ページ |
| 関連地名 | `related_places` | 保存したページに出てくる地名。その地名で探したときに見つけるためのヒント |
| タグ | `tags`（決まりは `src/lib/tags.ts`） | 保存したページに付ける、季節（春・夏・秋・冬・通年）と楽しみ方（温泉・ハイキングなど）。地名は入れない |
| 場所 | `MapPage`（`src/lib/map-page.ts`） | 同じ地名（title）のページをまとめたもの。ピン 1 つに当たる |
| 会話 | `useChat()`（`ChatProvider`。`src/app/chat.tsx`） | AI との会話と、声のやり取りの状態と操作。地図画面で 1 つだけ持つ |
| 話題 | `SelectedPlaces` | 地図で選んで AI に渡す場所 |
| 開いている旅行 | `openTrip`（型は `OpenTrip`。`PlansProvider`） | アプリ全体で 1 つだけ開いている旅行。なし・下書き・保存した旅行 のどれか |
| 下書き | `OpenTrip` の `draft` | 行き先が決まる前の、まだ保存していない新しい旅行 |
| 地図に出しているプラン | `shownPlan`（`PlansProvider`） | プランカードと地図の経路に出している、ただ 1 つのプラン |
| 旅行 | `Trip`（保存したものは `StoredTrip`。`src/lib/trips.ts`、テーブル `trips`） | 「北陸旅行」のような旅行そのもの。出発地点・時期・回りたい場所を持つ |
| 旅行の状態 | `TripStatus` | 計画中・行った |
| プラン | `Plan`（テーブル `plans`） | 1 つの旅行の回り方の案（「電車＋レンタカー」など）。1 つの旅行にいくつも作れる |
| プランの状態 | `PlanStatus` | 検討中・決定。旅行の中で 1 つを決定にする |
| 日 | `PlanDay` | プランの 1 日分（回る場所・移動・泊まる場所） |
| 区間 | `Leg` | 移動の 1 区間（どこからどこへ・交通手段・時間と費用の目安・値の出どころ） |
| 交通手段 | `TransportMode` | 車・電車・飛行機 など |
| 自宅 | `getHome`・`setHome`（`src/lib/home.ts`、テーブル `user_settings`） | 設定に登録する出発地点（最寄り駅か市区町村くらい）。設定画面の自宅の欄で登録する |
