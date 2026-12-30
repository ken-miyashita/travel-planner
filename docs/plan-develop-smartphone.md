# スマホで使いやすくする 実装計画

スマホで開いたときに、決めたプランと場所を、地図と一緒に見られるようにする。

**状態: 段階 1 は完了（#133・#134）。段階 2 は完了（#135・#136）。段階 3（共有からの保存）を実装し、確認待ち。** 各段階は、始める前に人の承認をもらう。

## 目的

スマホでしたいことの優先順位は、次のとおり。

1. 旅行先や移動中に、決めたプランと場所を見る（一番したいこと）
2. 外出先で、AI と話してプランを立てる
3. 見つけたページを、その場で保存する

## 前提

- 対象は Android の Chrome。確かめる機種は Pixel 6
- 配置は、画面の画素数ではなく CSS ピクセルで考える。Pixel 6 の横は 1080 画素だが、Web ページから見た幅は標準の設定で約 412px
- 幅 412px を基準に作り、360px でも崩れないようにする
- 幅 768px 未満、または高さ 500px 未満を「狭い画面」とし、そこだけ配置を変える。パソコンの画面は変えない
  - 高さも見るのは、Pixel 6 を横にすると幅が約 915px になり、幅だけではパソコンの配置に切り替わるため。高さが足りず使いにくい
  - パソコンでも、ウインドウを小さくして条件に当てはまれば、狭い画面の配置になる

## 課題

コードの寸法から見た判断で、実機ではまだ確かめていない。数字は幅 412px のとき。

| 場面 | 起きること | 直す段階 |
|---|---|---|
| ピンやプランを見る | 左の列（プランカードとポップアップ列）が左から 304px を占め、横に残る地図は約 108px しかない | 1 |
| プランの経路を見る | 世界地図になる問題は #131 で直した。ただし余白は左の列と AI パネルがある配置のままなので、経路が左の列の裏に隠れる | 1 |
| 凡例を見る | 左から 320px の位置に固定なので、約 92px の幅に押し込まれる | 1 |
| AI と話す | AI パネルの幅が 380px になり、地図もプランもほぼ隠れる。下に 175px の空きがあるので、会話欄も低い | 2 |
| 文字を打つ | キーボードで入力欄が隠れるおそれがある | 2 |
| 小さいボタンを押す | 閉じる・マイク・スピーカーなどが 28px 角で、指では押しにくい（目安は 44px） | 1・2 |
| ページを保存する | Chrome 拡張が使えず、「Web ページ登録」に URL を貼るしかない | 3 |

一覧・設定などのほかの画面は、幅に合わせて縮む作りなので、大きな問題はない見込み。段階 1 の確認のときに、あわせて見る。

## 考え方

狭い画面では、地図を全面に出し、ほかの部品は下から引き出す「下のシート」にまとめる。地図を見ながら、必要な分だけ中身を引き出せるようにする。

## ファイルの分け方

「何をするか」は 1 つだけ持ち、「どこにどう置くか」だけをスマホとパソコンで分ける。画面を丸ごと 2 つ作ると、プランの表示や AI の直しを、毎回 2 か所に入れることになるため。

### 4 つの層

| 層 | 役割 | スマホとパソコン | 置き場所 |
|---|---|---|---|
| 計算 | 画面を知らない決まり。経路の余白、シートの高さなど | 共通。配置の計算は別の関数にする | `src/lib/`（テストを付ける） |
| 状態 | 開いている旅行、選んだ場所、会話 | 共通 | `PlansProvider`、`SelectedPlacesProvider` など |
| 中身 | 日ごとの要約、プラン詳細、場所の説明、発言 | 共通 | `src/app/` |
| 配置 | 左の列か下のシートか、開閉、指やマウスの動き | 別々 | `src/app/map-desktop/` と `src/app/map-phone/` |

### ファイル

名前は案。作るときに変わったら、ここも直す。

```text
src/lib/map-page.ts            場所の型 MapPage（saved-pages-map.tsx から出す）
src/lib/map-sheet.ts           シートの高さと、どのタブを出すかの決まり（新規）
src/lib/map-camera.ts          経路の収め方と、ピンの画面上の位置の計算（新規）
src/lib/narrow-screen.ts       狭い画面の条件（新規。globals.css の narrow: とそろえる）
src/app/
  use-narrow-screen.ts         狭い画面かどうかの判定（新規。ここだけ）
  saved-pages-map.tsx          地図とピン。配置をどちらか選ぶ
  plan-route.tsx               経路と凡例の中身
  plan-content.tsx             プランの見出し・要約・合計・詳細・決定ボタン（plan-card.tsx から出す）
  place-content.tsx            場所の説明（saved-pages-map.tsx から出す）
  chat.tsx                     AI との会話と声の処理。状態を 1 つだけ持つ（段階 2-1 で ai-panel.tsx から出す）
  chat-content.tsx             話題欄・会話欄・入力欄・マイクなどのボタン（段階 2-1 で ai-panel.tsx から出す）
  map-desktop/
    ai-panel.tsx               AI パネルの枠（段階 2-1 で移す）
    plan-card.tsx              左の列の枠
    popup-layer.tsx            ポップアップ列・吹き出し線・動き（saved-pages-map.tsx から出す）
    hover-tooltip.tsx          ホバー表示（saved-pages-map.tsx から出す）
    fit-route.ts               経路の全体を見せる地図の動かし方（plan-route.tsx から出す）
    marker-points.ts           ピンの画面上の位置。吹き出し線とホバー表示で使う（saved-pages-map.tsx から出す）
  map-phone/
    bottom-sheet.tsx           つまみと 3 段階の大きさ。中身を知らない（新規）
    map-sheet.tsx              地図のシート・シートのタブ・プランのシート・場所のシート（新規）
    use-map-sheet.ts           地図のシートの状態（新規）
    fit-route.ts               経路の全体を見せる地図の動かし方（新規）
    ai-sheet.tsx               AI シート（段階 2-2 で新規）
    use-keyboard.ts            キーボードの上の、見えている範囲（段階 2-2 で新規）
```

`ai-panel.tsx` は、会話・音声の処理と見た目が 1 つの部品に入っている。段階 1 では触らず、段階 2-1 で、処理を `chat.tsx`、中身を `chat-content.tsx`、枠を `map-desktop/ai-panel.tsx` に分ける。処理は、AI パネルと AI シートの両方から使うので、`plans.tsx` と同じく Provider（`ChatProvider`）にする。

### 決まり

- 狭い画面かどうかで分岐するのは、配置を選ぶところだけ。中身の部品に「スマホなら」を書かない。余白や文字の大きさだけの違いは CSS で済ませる
- 配置の部品は、保存や AI の呼び出しを直接しない。状態の層の操作を呼ぶだけにする
- 片方の配置だけを描画する。CSS で隠すと両方が動き、AI パネルならマイクも二重に動きかねない
- 配置が切り替わると消えて困る状態（会話、入力中の文字など）は、配置の中に持たない。ウインドウの大きさを変えたり、タブレットを回したりすると切り替わるため

## 画面の部品の名前

段階 1 と 2 が終わったら、この節を `docs/ui-components.md` に移す。それまでは、こちらを作るときの基準にする。

- **共通**: 中身も名前も 1 つで、スマホとパソコンの両方で使う部品。置く場所や大きさは違ってもよい
- **パソコンだけ**・**スマホだけ**: 配置のための部品。片方の画面にしか出ない
- 「新」は、これから作るか、今は名前のない部分に付けた名前。印がないものは、今のコードにある名前
- 絵は [スマホの画面レイアウト案](https://claude.ai/artifact/CW7QP5k2YhcVkJZsYobfjH) にある（本人だけが見られる）。黒が共通、紫がスマホだけ、青がパソコンだけ。場所・時間・金額は例で、地図は概略

### 配置の対応

同じ中身を、スマホとパソコンでどの部品に入れるか。

| 中身（共通） | パソコン | スマホ |
|---|---|---|
| プラン | プランカード `PlanCard` | プランのシート `PlanSheet` |
| 場所の説明 | ポップアップ `PopupCard`（ポップアップ列に並べる） | 場所のシート `PlaceSheet` |
| AI との会話 | AI パネル `AiPanel` | AI シート `AiSheet`（段階 2） |
| 凡例 | 左の列のすぐ右 | 下のシートのすぐ上 |

### 共通: 地図の上

| 呼び名 | コードの名前 | 何か | 絵 |
|---|---|---|---|
| メニュー | `Menu` | 左上のハンバーガーメニュー | [パソコン](https://claude.ai/artifact/CW7QP5k2YhcVkJZsYobfjH#artboard-Parts-Desktop)・[開始](https://claude.ai/artifact/CW7QP5k2YhcVkJZsYobfjH#artboard-Parts-Phone-Start) |
| AI チャットボタン | `AiChatButton`（新） | 右上のボタン。AI パネルか AI シートを開く | [パソコン](https://claude.ai/artifact/CW7QP5k2YhcVkJZsYobfjH#artboard-Parts-Desktop)・[開始](https://claude.ai/artifact/CW7QP5k2YhcVkJZsYobfjH#artboard-Parts-Phone-Start) |
| 地図 | `SavedPagesMap` | 画面いっぱいの地図 | [開始](https://claude.ai/artifact/CW7QP5k2YhcVkJZsYobfjH#artboard-Parts-Phone-Start) |
| ピン | `PageMarker` | 保存した 1 つの場所。選ぶと赤になる | [開始](https://claude.ai/artifact/CW7QP5k2YhcVkJZsYobfjH#artboard-Parts-Phone-Start)・[場所](https://claude.ai/artifact/CW7QP5k2YhcVkJZsYobfjH#artboard-Parts-Phone-Place) |
| まとめピン | `ClusteredMarkers` | 近くのピンを件数付きでまとめたもの | [開始](https://claude.ai/artifact/CW7QP5k2YhcVkJZsYobfjH#artboard-Parts-Phone-Start) |
| 経路 | `PlanRoute` | 1 つのプランの経路の線 | [プラン](https://claude.ai/artifact/CW7QP5k2YhcVkJZsYobfjH#artboard-Parts-Phone-Plan) |
| 出発地点マーク | `OriginMarker` | プランの出発地点のしるし | [プラン](https://claude.ai/artifact/CW7QP5k2YhcVkJZsYobfjH#artboard-Parts-Phone-Plan) |
| 宿マーク | `LodgingMarker` | 泊まる場所のしるし | [プラン](https://claude.ai/artifact/CW7QP5k2YhcVkJZsYobfjH#artboard-Parts-Phone-Plan) |
| 宿の候補マーク | `LodgingCandidateMarker` | 宿の候補カードと同じ番号のしるし | [AI](https://claude.ai/artifact/CW7QP5k2YhcVkJZsYobfjH#artboard-Parts-Phone-Chat) |
| 凡例 | `RouteLegend` | 経路の色と線の形、電車の線の出典 | [パソコン](https://claude.ai/artifact/CW7QP5k2YhcVkJZsYobfjH#artboard-Parts-Desktop)・[プラン](https://claude.ai/artifact/CW7QP5k2YhcVkJZsYobfjH#artboard-Parts-Phone-Plan) |

### 共通: プランの中身

| 呼び名 | コードの名前 | 何か | 絵 |
|---|---|---|---|
| プランの見出し | `PlanHeader`（新。今の `CardHeader`） | 旅行の名前・プラン切り替え・状態・閉じるボタンの行。下書きでも出す | [パソコン](https://claude.ai/artifact/CW7QP5k2YhcVkJZsYobfjH#artboard-Parts-Desktop)・[詳細](https://claude.ai/artifact/CW7QP5k2YhcVkJZsYobfjH#artboard-Parts-Phone-Detail) |
| プラン切り替え | `PlanSwitcher`（新） | 同じ旅行のプランを切り替えるドロップダウンメニュー | [プラン](https://claude.ai/artifact/CW7QP5k2YhcVkJZsYobfjH#artboard-Parts-Phone-Plan) |
| プランの状態の印 | `PlanStatusBadge` | 検討中・決定 | [プラン](https://claude.ai/artifact/CW7QP5k2YhcVkJZsYobfjH#artboard-Parts-Phone-Plan) |
| 旅行を閉じるボタン | `CloseTripButton`（新） | 見出しの右の X | [プラン](https://claude.ai/artifact/CW7QP5k2YhcVkJZsYobfjH#artboard-Parts-Phone-Plan) |
| 日ごとの要約 | `PlanSummary`（新） | 1 日 1 行の予定 | [パソコン](https://claude.ai/artifact/CW7QP5k2YhcVkJZsYobfjH#artboard-Parts-Desktop)・[プラン](https://claude.ai/artifact/CW7QP5k2YhcVkJZsYobfjH#artboard-Parts-Phone-Plan) |
| 合計 | `PlanTotals`（新） | 合計の移動時間と費用の目安 | [パソコン](https://claude.ai/artifact/CW7QP5k2YhcVkJZsYobfjH#artboard-Parts-Desktop)・[プラン](https://claude.ai/artifact/CW7QP5k2YhcVkJZsYobfjH#artboard-Parts-Phone-Plan) |
| 詳しくボタン・たたむボタン | `PlanDetailToggle`（新） | プラン詳細を開く・閉じる。スマホでは、シートを「大」「中」にする | [プラン](https://claude.ai/artifact/CW7QP5k2YhcVkJZsYobfjH#artboard-Parts-Phone-Plan)・[詳細](https://claude.ai/artifact/CW7QP5k2YhcVkJZsYobfjH#artboard-Parts-Phone-Detail) |
| プラン詳細 | `PlanDetail` | 日ごとの移動の区間・泊まる場所 | [詳細](https://claude.ai/artifact/CW7QP5k2YhcVkJZsYobfjH#artboard-Parts-Phone-Detail) |
| 決定ボタン | `PlanStatusButton` | 「決定にする」「検討中に戻す」 | [パソコン](https://claude.ai/artifact/CW7QP5k2YhcVkJZsYobfjH#artboard-Parts-Desktop)・[プラン](https://claude.ai/artifact/CW7QP5k2YhcVkJZsYobfjH#artboard-Parts-Phone-Plan) |

### 共通: 場所の中身

| 呼び名 | コードの名前 | 何か | 絵 |
|---|---|---|---|
| 場所の説明 | `PlaceInfo`（新。今は `PopupCard` の中） | 地名・保存したページの件数・タグ・概要ページへのリンク | [パソコン](https://claude.ai/artifact/CW7QP5k2YhcVkJZsYobfjH#artboard-Parts-Desktop)・[場所](https://claude.ai/artifact/CW7QP5k2YhcVkJZsYobfjH#artboard-Parts-Phone-Place) |
| 場所を閉じるボタン | `ClosePlaceButton`（新） | その場所の選択を外す X | [場所](https://claude.ai/artifact/CW7QP5k2YhcVkJZsYobfjH#artboard-Parts-Phone-Place) |

### 共通: AI との会話の中身

| 呼び名 | コードの名前 | 何か | 絵 |
|---|---|---|---|
| マイクボタン | `MicButton`（新） | 聞き取りのオン・オフ | [パソコン](https://claude.ai/artifact/CW7QP5k2YhcVkJZsYobfjH#artboard-Parts-Desktop)・[AI](https://claude.ai/artifact/CW7QP5k2YhcVkJZsYobfjH#artboard-Parts-Phone-Chat) |
| スピーカーボタン | `SpeakerButton`（新） | 読み上げのオン・オフ | [パソコン](https://claude.ai/artifact/CW7QP5k2YhcVkJZsYobfjH#artboard-Parts-Desktop)・[AI](https://claude.ai/artifact/CW7QP5k2YhcVkJZsYobfjH#artboard-Parts-Phone-Chat) |
| 最初からボタン | `ResetChatButton`（新） | 会話を消す。旅行は開いたまま | [パソコン](https://claude.ai/artifact/CW7QP5k2YhcVkJZsYobfjH#artboard-Parts-Desktop)・[AI](https://claude.ai/artifact/CW7QP5k2YhcVkJZsYobfjH#artboard-Parts-Phone-Chat) |
| 話題欄 | `TopicBar` | 地図で選んだ場所を並べる欄 | [パソコン](https://claude.ai/artifact/CW7QP5k2YhcVkJZsYobfjH#artboard-Parts-Desktop)・[AI](https://claude.ai/artifact/CW7QP5k2YhcVkJZsYobfjH#artboard-Parts-Phone-Chat) |
| 会話欄 | `ChatLog` | 会話が流れる欄 | [パソコン](https://claude.ai/artifact/CW7QP5k2YhcVkJZsYobfjH#artboard-Parts-Desktop)・[AI](https://claude.ai/artifact/CW7QP5k2YhcVkJZsYobfjH#artboard-Parts-Phone-Chat) |
| 会話の区切り | `ChatDivider` | 旅行を開いた・閉じたところの線と説明 | [AI](https://claude.ai/artifact/CW7QP5k2YhcVkJZsYobfjH#artboard-Parts-Phone-Chat) |
| 最初の言葉 | `newTripGreeting` | 「新規の旅行」を押したときの決まった文。発言として出す | — |
| 発言 | `MessageBubble` | 1 つ 1 つの発言 | [パソコン](https://claude.ai/artifact/CW7QP5k2YhcVkJZsYobfjH#artboard-Parts-Desktop)・[AI](https://claude.ai/artifact/CW7QP5k2YhcVkJZsYobfjH#artboard-Parts-Phone-Chat) |
| 会話欄の部品 | `ChatWidgetView` | 次の 4 つのどれかを出す入れ物 | — |
| 交通案カード | `TransportOptionCard` | 交通手段の案 | [パソコン](https://claude.ai/artifact/CW7QP5k2YhcVkJZsYobfjH#artboard-Parts-Desktop) |
| 宿の候補カード | `LodgingOptionCard` | 宿の候補 1 つ | [AI](https://claude.ai/artifact/CW7QP5k2YhcVkJZsYobfjH#artboard-Parts-Phone-Chat) |
| 比較表 | `PlanComparisonTable` | プランを比べる表。スマホでは横にスクロールする | — |
| 旅行一覧 | `TripList`（`plan-chat-widgets.tsx`） | 保存した旅行の一覧 | — |
| 入力欄 | `ChatInput` | 文字を打って送る欄 | [パソコン](https://claude.ai/artifact/CW7QP5k2YhcVkJZsYobfjH#artboard-Parts-Desktop)・[AI](https://claude.ai/artifact/CW7QP5k2YhcVkJZsYobfjH#artboard-Parts-Phone-Chat) |

### パソコンだけ

| 呼び名 | コードの名前 | 何か | 絵 |
|---|---|---|---|
| 左の列 | （`COLUMN_*`） | プランカードとポップアップ列を縦に並べる場所 | [パソコン](https://claude.ai/artifact/CW7QP5k2YhcVkJZsYobfjH#artboard-Parts-Desktop) |
| プランカード | `PlanCard` | プランの中身を入れる枠 | [パソコン](https://claude.ai/artifact/CW7QP5k2YhcVkJZsYobfjH#artboard-Parts-Desktop) |
| ポップアップ列 | `PopupLayer` | ポップアップを縦に並べる場所 | [パソコン](https://claude.ai/artifact/CW7QP5k2YhcVkJZsYobfjH#artboard-Parts-Desktop) |
| ポップアップ | `PopupCard` | 場所の説明を入れる枠 | [パソコン](https://claude.ai/artifact/CW7QP5k2YhcVkJZsYobfjH#artboard-Parts-Desktop) |
| 吹き出し線 | `PopupLine`（新。今は `PopupLayer` の中） | ポップアップとピンを結ぶ線 | [パソコン](https://claude.ai/artifact/CW7QP5k2YhcVkJZsYobfjH#artboard-Parts-Desktop) |
| 列のスクロールボタン | `ScrollButton` | ポップアップが収まらないときの上下の矢印 | — |
| ホバー表示 | `HoverTooltip` | ピンにマウスを乗せたときの小さな表示 | [パソコン](https://claude.ai/artifact/CW7QP5k2YhcVkJZsYobfjH#artboard-Parts-Desktop) |
| AI パネル | `AiPanel` | AI との会話を入れる、右に開く枠 | [パソコン](https://claude.ai/artifact/CW7QP5k2YhcVkJZsYobfjH#artboard-Parts-Desktop) |
| 地図の拡大・縮小ボタン | （Google の部品） | スマホでは出さない | [パソコン](https://claude.ai/artifact/CW7QP5k2YhcVkJZsYobfjH#artboard-Parts-Desktop) |

### スマホだけ

「地図のシート」は、どの中身を出すかを決める部品で、見た目は持たない。AI シートとその閉じるボタンは段階 2 で作るので、名前は仮。

| 呼び名 | コードの名前 | 何か | 絵 |
|---|---|---|---|
| 下のシート | `BottomSheet`（新） | 下から引き出す枠。小・中・大の大きさを持ち、中身は知らない | [プラン](https://claude.ai/artifact/CW7QP5k2YhcVkJZsYobfjH#artboard-Parts-Phone-Plan)・[詳細](https://claude.ai/artifact/CW7QP5k2YhcVkJZsYobfjH#artboard-Parts-Phone-Detail) |
| つまみ | `SheetHandle`（新） | 下のシートの上端。動かすか押すかして大きさを変える | [プラン](https://claude.ai/artifact/CW7QP5k2YhcVkJZsYobfjH#artboard-Parts-Phone-Plan) |
| 地図のシート | `MapSheet`（新） | どのタブを出すかを決め、プランのシート・場所のシート・AI シート（段階 2）を切り替える | — |
| プランのシート | `PlanSheet`（新） | 下のシートに、プランの中身を入れたもの | [プラン](https://claude.ai/artifact/CW7QP5k2YhcVkJZsYobfjH#artboard-Parts-Phone-Plan) |
| 場所のシート | `PlaceSheet`（新） | 下のシートに、選んだ場所の説明を並べたもの | [場所](https://claude.ai/artifact/CW7QP5k2YhcVkJZsYobfjH#artboard-Parts-Phone-Place) |
| シートのタブ | `SheetTabs`（新） | 下のシートの上端で、「プラン」「場所」「AI」（段階 2）を切り替える。中身が 2 つ以上あるときだけ出す | [場所](https://claude.ai/artifact/CW7QP5k2YhcVkJZsYobfjH#artboard-Parts-Phone-Place)・[AI](https://claude.ai/artifact/CW7QP5k2YhcVkJZsYobfjH#artboard-Parts-Phone-Chat) |
| AI シート | `AiSheet`（新。段階 2） | 下のシートに、AI との会話を入れたもの | [AI](https://claude.ai/artifact/CW7QP5k2YhcVkJZsYobfjH#artboard-Parts-Phone-Chat) |
| マイクの印 | `MicOnMark`（新。段階 2） | 「AI」タブの赤い印。マイクがオンの間に出す | [AI](https://claude.ai/artifact/CW7QP5k2YhcVkJZsYobfjH#artboard-Parts-Phone-Chat) |
| AI シートを閉じるボタン | `CloseAiSheetButton`（新。段階 2） | AI シートを閉じて、マイクと読み上げを止める。「AI」タブも消える | [AI](https://claude.ai/artifact/CW7QP5k2YhcVkJZsYobfjH#artboard-Parts-Phone-Chat) |

### 共通: ほかの画面

配置もスマホとパソコンで同じ。幅に合わせて縮むだけにする。

| 画面 | 呼び名 | コードの名前 | 何か | 絵 |
|---|---|---|---|---|
| Web ページ一覧 | タグ付けボタン | `TagPagesButton` | まだタグのないページに、まとめてタグを付ける | [絵](https://claude.ai/artifact/CW7QP5k2YhcVkJZsYobfjH#artboard-Parts-List) |
| Web ページ登録・編集 | 登録・編集フォーム | `SavedPageForm` | URL・地名・関連地名・コメントを入れるフォーム | [絵](https://claude.ai/artifact/CW7QP5k2YhcVkJZsYobfjH#artboard-Parts-Edit) |
| 編集 | タグ欄 | `TagField` | タグを選ぶ欄 | [絵](https://claude.ai/artifact/CW7QP5k2YhcVkJZsYobfjH#artboard-Parts-Edit) |
| 編集 | 削除ボタン | `DeletePageButton` | ページを削除する | [絵](https://claude.ai/artifact/CW7QP5k2YhcVkJZsYobfjH#artboard-Parts-Edit) |
| 旅行一覧 | 旅行一覧画面の旅行 | `TripItem`（`trips/trip-list.tsx`） | 旅行 1 つ分 | [絵](https://claude.ai/artifact/CW7QP5k2YhcVkJZsYobfjH#artboard-Parts-Trips) |
| 旅行一覧 | 旅行の状態の印 | `TripStatusBadge` | 計画中・行った。会話欄の旅行一覧でも使う | [絵](https://claude.ai/artifact/CW7QP5k2YhcVkJZsYobfjH#artboard-Parts-Trips) |
| 旅行一覧 | 旅行の削除ボタン（削除の確認ダイアログ） | `DeleteTripButton` | 確かめてから旅行を消す | [絵](https://claude.ai/artifact/CW7QP5k2YhcVkJZsYobfjH#artboard-Parts-Trips) |
| 設定 | 自宅の欄 | `HomeForm` | 自宅を登録する欄 | [絵](https://claude.ai/artifact/CW7QP5k2YhcVkJZsYobfjH#artboard-Parts-Settings) |
| 設定 | ダイアログボタン | `DialogButton` | パスワード変更とログアウトのダイアログを開く | [絵](https://claude.ai/artifact/CW7QP5k2YhcVkJZsYobfjH#artboard-Parts-Settings) |

## 段階 1: 地図とプラン

左の列の中身を、新しく作る下のシートに移す。プルリクエストを 2 つに分ける。先に整理だけを済ませると、パソコンの画面が崩れたときに、どちらの変更が原因か分かる。

- **段階 1-1: ファイルの整理。** 上の「ファイルの分け方」に沿って、今の部品を中身と配置に分ける。動きも見た目も変えない。スマホ用のファイルはまだ作らない
- **段階 1-2: スマホの配置。** 狭い画面の判定と下のシートを足す。下の「シートの大きさ」から「ボタン」までは、すべてこちらで作る

### シートの大きさ

| 状態 | 見えるもの |
|---|---|
| 小 | 旅行とプランの名前だけ（タブがあるときは、タブも）。地図がほぼ全面に見える |
| 中（画面の半分弱） | 日ごとの要約と合計。上に経路の地図が見える |
| 大（ほぼ全面） | プラン詳細（移動の区間・宿のリンクなど） |

- 上端のつまみを、指で動かすか押すかして切り替える
- 中身があふれたら、シートの中でスクロールする

### シートに出すもの

- 旅行を開くと、「中」で出る。下書きや、プランがまだない旅行でも出す
- ピンを押すと、中身がその場所の説明（今のポップアップの中身）に替わる
- ピンを 1 つだけ押したときは、中身が少ないので、シートを「中」より低くして地図を広く残す
- ピンを複数選んでいるときは、場所の説明を縦に並べる
- 開いている旅行も、選んだピンもなければ、シートは出さない
- 吹き出し線は出さない。選んだピンは、今と同じく赤で見分ける

### シートのタブ

シートは 1 枚だけにし、重ねない。中身が 2 つ以上あるときは、上端のタブで切り替える。段階 1 では「プラン」と「場所」、段階 2 で「AI」を足す。

- 「プラン」は旅行を開いているとき、「場所」はピンを選んでいるとき、「AI」は AI シートを開いているときにある。「場所」には、選んでいる数を付ける
- タブを切り替えても、選んだ場所や開いている旅行は変わらない
- 見ているタブの中身がなくなったら（最後の場所を閉じたときなど）、直前に見ていたタブに移る。残りがなければシートを閉じる
- 自分でタブを変えなくても切り替わるのは、次のとき

| 画面でしたこと | AI シートを見ているとき | それ以外 |
|---|---|---|
| ピンを押して選ぶ | AI のまま。「場所」の数が増える | 「場所」に切り替わる |
| 旅行を開く | AI のまま。地図の経路は変わる | 「プラン」に切り替わる |
| 「AI チャット」ボタンを押す | ー | 「AI」に切り替わる |

- AI がしたこと（検索で見つけた場所のピンを選ぶ、旅行やプランを変える）では、どのタブを見ていても切り替えない。見ている途中で画面が変わらないようにするため

### 地図

- 経路は、シートに隠れない範囲に全体が収まるように表示する
- 凡例は、シートのすぐ上に小さく出す。電車の線の出典（Transitous と OpenStreetMap）のリンクは、利用条件なので必ず見えるようにする
- Google のロゴと利用規約の表示は、隠してはいけないので、シートのすぐ上に見えるようにする。凡例とも重ねない
- 地図の拡大・縮小ボタンは、狭い画面では出さない。指で拡大・縮小できるため

### ボタン

- シートの中の閉じるボタンなどは、指で押せる範囲を 44px 角くらいにする

### 変えないもの

- パソコンの画面
- AI パネル。段階 1 の間は、開くと今と同じくほぼ全面に出る

### 確かめること

段階 1-1:

- `npm run lint`・`npm test`・`npm run build` を通す。今あるテストは変えない
- パソコンの Chrome で、次が今までと変わらないことを人が確かめる
  - プランカードの表示、プランの切り替え、「詳しく」と「たたむ」、「決定にする」
  - ピンを選ぶ・外すときのポップアップと吹き出し線の動き、列のスクロール
  - 旅行一覧画面のプラン詳細
- `docs/ui-components.md` に、「画面の部品の名前」のうち、整理で変わった名前とファイルの場所を反映する

段階 1-2:

- シートの高さ、タブの切り替わり、経路の余白の計算は、画面から切り離した関数にしてテストを足す。今あるテストは変えない
- `npm run lint`・`npm test`・`npm run build` を通す
- プレビュー版を Pixel 6 で開き、次を人が確かめる（スマホの Chrome で Vercel へのログインが必要）
  - つまみの操作と、地図を動かす操作がぶつからない
  - 経路の全体が、シートの上に見える
  - タブで、場所の説明とプランを行き来できる。戻っても、選んだ場所が残る
  - Chrome のアドレスバーが出入りしても、シートの位置がずれない
  - スマホを横にしても下のシートのまま使え、戻しても開いている旅行と選んだ場所が残る
- パソコンの Chrome で、画面が今までと変わらないことを確かめる
- `docs/spec.md` を直し、`docs/ui-components.md` に、スマホだけの部品（AI シートを除く）を反映する

## 段階 2: AI チャット

段階 1 と同じく、プルリクエストを 2 つに分ける。

- **段階 2-1: ファイルの整理。** AI パネルを、処理・中身・枠に分ける。動きも見た目も変えない
- **段階 2-2: AI シート。** 下の決まりは、すべてこちらで作る

- AI との会話も下のシートに出し（AI シート）、「AI」タブを足す。大きさは「半分」と「全画面」を切り替える。半分なら、地図を見ながら話せる
- 会話の途中で開いている旅行を見たいときは、「プラン」タブを押す。「AI」タブで会話に戻る（[絵](https://claude.ai/artifact/CW7QP5k2YhcVkJZsYobfjH#artboard-Chat-Plan)）
- 会話の途中でピンを押しても、AI シートのままにする。ピンが赤くなり、話題欄に入り、「場所」の数が増える（[絵](https://claude.ai/artifact/CW7QP5k2YhcVkJZsYobfjH#artboard-Chat-Pin)）。会話中にピンを押すのは、AI に場所を渡す操作でもあるため。説明を見たいときは「場所」タブを押す（[絵](https://claude.ai/artifact/CW7QP5k2YhcVkJZsYobfjH#artboard-Chat-Place)）
- 全画面のときは地図が見えないので、ピンを押すには、先に「半分」に戻す
- ほかのタブを見ている間も、会話・返答・読み上げ・聞き取りを続ける。プランを見ながら「2 日目をゆっくりにして」と話せるようにする。マイクがオンの間は、「AI」タブに赤い印を出す
- マイクを止めるのは、マイクボタンか、AI シートを閉じたとき。AI シートを閉じても、会話は残る
- 「AI チャット」の見出しは出さない。タブが見出しを兼ねる。マイク・スピーカー・最初から のボタンは、話題欄の右に置く
- 「AI チャット」ボタンは、AI シートを開いている間は隠す。「AI」タブと閉じるボタンがあるため
- 「新規の旅行」を押したら、ほかのタブを見ていても「AI」に切り替える。AI が話しかけるため
- 横にした低い画面では、「半分」に会話欄が入らないので、「半分」も「全画面」と同じ高さにする
- キーボードが出ても、入力欄が見えるようにする。キーボードの上の、見えている範囲いっぱいに広げる
- マイク・スピーカーなどのボタンを、指で押しやすい大きさにする
- 声のやり取りが Android の Chrome で動くかを確かめる。音声認識の出方が、パソコンと違うことがある

### 確かめること（段階 2-2）

- `npm run lint`・`npm test`・`npm run build` を通す
- プレビュー版を Pixel 6 で開き、次を人が確かめる
  - 声で話すと、言葉が 1 回だけ正しく入り、返答が読み上げられる。読み上げの声を、自分の言葉として拾わない
  - 入力欄を押してキーボードが出ても、入力欄が見える。閉じると元の大きさに戻る
  - 話しながら「プラン」「場所」を見て、「AI」に戻れる。その間も声が続く
  - AI シートを閉じると、マイクが止まる
- パソコンの Chrome で、AI パネルが今までと変わらないことを確かめる

## 段階 3: 保存

- アプリをホーム画面に追加できるようにし、Android の「共有」から保存できるようにする（Web Share Target。`src/app/manifest.ts`）。Service Worker は、インストールにいらなくなったので作らない
- ホーム画面から開くと、アドレスバーのない画面（`standalone`）で開く。Chrome で開いたときは今のまま
- アイコンは、地図のピン（`public/icons/`）
- 共有された URL は「Web ページ登録」の画面に入れ、本人が確かめてから保存する。Android では URL が `text` に入ってくるので、文の中から取り出す（`src/lib/share-target.ts`）
- ログインが切れているときは、ログインしたあとに、URL の入った登録画面へ戻す。ほかの場所には戻さない（よそのサイトへ送られるのを防ぐため）
- ブラウザは manifest をログインの cookie なしで読むので、ログイン転送（`proxy.ts`）の対象から外す

### 確かめること

- `npm run lint`・`npm test`・`npm run build` を通す
- プレビュー版で、`/register?text=https%3A%2F%2Fexample.com%2F` を開くと URL が入っていること
- マージのあと、本番を Pixel 6 で開き、次を人が確かめる。プレビュー版は Vercel のログインで守られていて、インストールできるか分からないため
  - Chrome のメニューからホーム画面に追加でき、ピンのアイコンが出る。開くとアドレスバーがない
  - Chrome と、ほかのアプリの「共有」に「旅行プランナー」が出て、URL の入った登録画面が開き、保存できる
  - アプリの画面でも、AI と声で話せる

## この計画でしないこと

- iPhone に合わせた調整。入力欄を押すと画面が拡大される問題や、「共有」からの保存の方法が Android と違う
- 電波が届かない場所で使えるようにすること
