# CLAUDE.md

このファイルは、このリポジトリで作業する Claude Code (claude.ai/code) 向けのガイドです。

## プロジェクトの状況

- `docs/` 以下で計画した機能は、すべて実装済み（下の「アーカイブ」）
- 今後は、直したい点を GitHub Issues に書き、`claude` ラベルを付けたものを GitHub Actions の中の Claude Code が直してプルリクエストにする

## 決まり

作業の決まりは `.claude/rules/` にあり、毎回自動で読み込まれる。決まりが変わったら、そのファイルを直す。

- `git-and-pr.md`: ブランチ・プルリクエスト・マージ・秘密情報のコミット、手元での進め方
- `testing.md`: テストの書き方と確かめ方。今あるテストは勝手に変えない
- `automation.md`: Issue に `claude` ラベルが付いたときに、GitHub Actions の中で動く Claude Code の決まり
- `environments.md`: 本番・プレビュー・自動テストの環境と、秘密情報の置き場所

## コマンド

- `npm run dev`: 開発サーバー（http://localhost:3000）
- `npm run build`: 本番ビルド（型チェックも含む）
- `npm run lint`: ESLint
- `npm test`: テスト（Vitest）。`npm run test:watch` で変更のたびに動かす
- `npm run build:extension`: Chrome 拡張を `extension/dist/` にビルド（`tsc -p extension`）。Chrome の拡張機能ページで「パッケージ化されていない拡張機能を読み込む」から `extension/` フォルダを選ぶ
- `npm run figures`: `docs/ui-components.md` の画面の図（`docs/figures/`）を作り直す。画面の部品を足したり、名前や見た目を変えたりしたら動かし、できた図を目で見る。使い方は `tools/figures/README.md`

## 構成

- Next.js 16（App Router、`src/app/`）。`next.config.ts` で Cache Components を有効にしているので、リクエストごとのデータ（`cookies()`、`connection()`、キャッシュしない fetch など）を読むコンポーネントは `<Suspense>` で囲む
- Supabase クライアントは `src/lib/supabase/`。サーバー側は `server.ts`、ブラウザ側は `client.ts`、環境変数の読み取りは `env.ts`
- ログインは Supabase Auth のメールとパスワード。`src/proxy.ts` が cookie のセッションを更新し、未ログインなら `/login` に送る。データを読み書きする前には必ず `src/lib/auth.ts` の `requireUser()` を呼ぶ
- パスワードは、ログイン中なら `/settings` のパスワード変更ダイアログ（今のパスワードでサインインし直してから変える。旧 `/settings/password` は `/settings` に転送する）、忘れたら `/forgot-password` → メールのリンク → `/auth/confirm` → `/reset-password` で変える。メールは Supabase の標準のテンプレート（カスタム SMTP がないと変えられない）なので、リンクは PKCE の `code` で戻ってきて、メールを頼んだのと同じブラウザで開く必要がある。`/reset-password` は、メールのリンクから入って 1 時間以内のセッションでしか使えない（`src/lib/password.ts`）。再設定が済んだら全部の端末（Chrome 拡張を含む）からログアウトさせ、新しいパスワードでログインし直してもらう
- データベースのテーブルは `supabase/migrations/` の SQL で定義する。Supabase の SQL Editor で手で実行する（CLI は使っていない）。行レベルセキュリティで本人のデータだけを読み書きできるようにしている
- 地図は `src/app/saved-pages-map.tsx`（Client Component）。`@vis.gl/react-google-maps` でピンを立て、`@googlemaps/markerclusterer` で近くのピンをまとめる。その上に重ねる部品は、中身（`plan-content.tsx`・`place-content.tsx`）と配置（パソコンは `src/app/map-desktop/`、スマホは `src/app/map-phone/`）に分け、配置の部品は枠と並べ方だけを持つ。どちらの配置を使うかは `saved-pages-map.tsx` だけで決め（条件は `src/lib/narrow-screen.ts`）、中身の部品では CSS の `narrow:` で大きさだけを変える
- 緯度経度は、保存・更新のときにサーバー側で地名（title）から求める（`src/lib/geocode.ts`、Geocoding API）。見つからなければ null のまま保存し、地図には出さない
- AI パネルのチャット（`/api/chat`）で AI に渡すツールは、ツールごとの権限を `src/lib/tool-permissions.ts` の表に書き、AI に渡す前に、許した権限（`CHAT_ALLOWED_PERMISSIONS`）の中に収まるかを確かめる。ツールを足したら表にも足す。許す権限を広げるときは、テスト（`src/app/api/chat/route.test.ts`）も変える
- AI との会話と声の処理は `ChatProvider`（`src/app/chat.tsx`、地図画面の `layout.tsx`）が 1 つだけ持つ。中身の部品は `src/app/chat-content.tsx`、枠は `src/app/map-desktop/ai-panel.tsx`（パソコン）と `src/app/map-phone/ai-sheet.tsx`（スマホ）。地図のように重い部品では、返答の文字が届くたびに描き直さないよう `useChat()` ではなく `useChatOpen()` を使う。枠や中身の部品に会話の状態を持たせない（枠が替わると消え、2 つ置くとマイクも二重に動く）
- 開いている旅行は `PlansProvider`（`src/app/plans.tsx`、ルートの `layout.tsx`）が 1 つだけ持つ（決まりは `src/lib/plan-state.ts`）。画面の操作は状態を直接変え、AI のツールは出来事（`src/lib/plan-events.ts`）で同じ状態を変える。`/api/chat` には id だけを送り、サーバーが読み直して AI に伝える。URL の `?trip=` は `src/app/open-trip-url.tsx` が合わせる
- 旅行を閉じたら、AI パネルはそれより前の会話を `/api/chat` に送らない（「閉じた」と伝えるだけでは、AI が旅行の話を続けるため）。会話欄の区切りと「新規の旅行」の最初の言葉は `src/lib/chat-notes.ts` で、画面の中だけで持ち、AI には送らない
- 読み上げの声をマイクが拾わないよう、パソコンの Chrome（135 以降）では、エコーキャンセルをかけたマイクの音（`src/lib/voice/microphone.ts`）を音声認識に渡す（`src/lib/voice/browser.ts`）。渡せない環境（スマホなど）と、渡してもうまく動かないときは、読み上げ中だけ聞き取りを止める。聞き取った文字を読み上げた文と比べて捨てる方法には戻さない（人の言葉まで捨ててしまうため）
- 音声認識の方式は `src/lib/voice/recognizer.ts` の `recognitionMethod()` だけで選ぶ（今は iPad・iPhone がクラウド、ほかはブラウザ）。クラウド（`src/lib/voice/cloud.ts`）は、マイクを開いたままにし、話し終わるごとに録音を `/api/stt` に送って Google Cloud Speech-to-Text で文字にする。端末の種類で分ける処理を、方式の中に書かない
- 読み上げに重なった短い言葉は、音声認識に届いても文字にならないことがあるので、エコーを消したマイクの音の、大きさと声の高さの有無でも人の声に気づく（決まりは `src/lib/voice/voice-activity.ts`）。音だけで止めるのは読み上げだけで、返答は止めない（咳などの間違いで返答を失わないため）。文字が届いたら返答も止める
- Google Maps のキーは 2 つに分ける。ブラウザ用 `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY`（Maps JavaScript API、リファラー制限）と、サーバー用 `GOOGLE_MAPS_SERVER_API_KEY`（Geocoding API。チャットの読み上げの Cloud Text-to-Speech API にも使う。`src/lib/tts.ts`。クラウドの音声認識の Cloud Speech-to-Text API にも使う。`src/lib/stt.ts`。プランの車の経路の Routes API にも使う）
- プランの経路の線は、保存するときにサーバーで求める（`src/lib/route-path.ts`）。車は Routes API、電車は Transitous（無料の経路検索。キーはいらない）。求められなければ直線にする。Transitous の利用条件で、`User-Agent` にアプリの名前・版・連絡先を入れ、地図に出典（Transitous と OpenStreetMap）のリンクを出す。利用条件にソースコードの公開（OSI のライセンス）があるので、リポジトリは MIT ライセンス（`LICENSE`）にしている
- プランの宿の候補は、Places API (New) で探す（`src/lib/lodging-search.ts`、サーバー用のキー）。宿の名前とリンクは AI に書かせず、選んだときにサーバーが ID から読み直す
- 保存時は、サーバーが元ページを取ってきて本文と写真の URL を取り出す（`src/lib/fetch-page.ts`。内部ネットワークのアドレスには接続しない）。地名や関連地名（`related_places`）が空なら Claude が本文から決める（`src/lib/ai.ts`、モデルは `claude-haiku-5-5`、構造化出力）
- 季節と楽しみ方のタグ（`tags`）は、保存の返事を返したあとに `after` で Claude が付ける（`src/lib/tag-pages.ts`）。タグの一覧と、AI の答えを整える決まりは `src/lib/tags.ts`。`tagged_at` が null のページは、まだ付けていない。タグ付けでは `updated_at` を変えない（場所の要約が作り直しになる）。チャットの AI は `find_places_by_tags`（`src/lib/tag-tools.ts`）でタグから場所を探す
- 地図のピンと概要ページ（`/places/[place]`）は、同じ地名（title）のページを 1 つの場所として扱う。概要の AI 要約は `place_summaries` テーブルに保存し、元のページが変わったときだけ作り直す（`src/lib/place-summary.ts`）
- 写真はコピーせず、元サイトの画像 URL をそのまま表示して出典リンクを添える
- 保存処理の本体は `src/lib/save-page.ts`。画面のフォーム（`src/app/actions.ts`）と Chrome 拡張用の API（`src/app/api/pages/route.ts`）の両方から使う
- 登録前の確認: 登録画面（`SavedPageForm` の `preview`）と拡張のポップアップ（`extension/popup.html`）は、URL が決まると `src/lib/preview-page.ts`（保存しない。拡張からは `/api/pages/preview`）で AI の地名とタグを調べ、人が直してから保存する。確かめたタグは `savePage` の `tags` で保存し、そのときは保存後の AI のタグ付けをしない
- Chrome 拡張（`extension/`、Manifest V3、TypeScript を tsc でそのまま出力）は Supabase に直接ログインし、アクセストークンを `Authorization: Bearer` で `/api/pages` に送る。API はそのトークンの本人として Supabase に書くので、行レベルセキュリティがそのまま効く。`/api/*` は `proxy.ts` のログイン転送の対象外で、各 Route Handler がトークンを確かめる
- Android の「共有」からの保存は、`src/app/manifest.ts` の `share_target` で `/register` を開くだけ（保存はしない）。URL は `text` に入ってくるので `src/lib/share-target.ts` で取り出す。ブラウザは manifest をログインの cookie なしで読むので、`proxy.ts` の対象から外している（個人の情報を入れない）。ログイン後の戻り先（`?next=`）は登録画面だけを許す。アイコンは `public/icons/`
- 環境変数は `.env.example` を `.env.local` にコピーして値を入れる。Vercel では同じ名前の環境変数をプロジェクト設定に入れる

## Next.js について

@AGENTS.md

## 画面の部品の名前

画面の部品の呼び名とコードの名前は `docs/ui-components.md` にあります。説明文でもコードでも、この表の名前を使ってください。部品を足したり名前を変えたりしたら、この表も直してください。

@docs/ui-components.md

## 仕様

アプリの仕様は `docs/spec.md` にあります。仕様が変わったら、このファイルではなく `docs/spec.md` を更新してください。

@docs/spec.md

## 技術スタック

使う技術は `docs/tech-stack.md` にあります。技術を変えたら `docs/tech-stack.md` を更新してください。

@docs/tech-stack.md

## アーカイブ

完了した計画です。経緯を知りたいときだけ読んでください（自動では読み込みません）。

- `docs/plan-develop-mvp.md`: MVP の実装計画（段階 1〜5、完了）
- `docs/plan-develop-automation.md`: 開発自動化の計画（段階 1〜7、完了）。今も使う決まりは `.claude/rules/` に移した
- `docs/plan-develop-voice.md`: 地図で選んだ地点について AI と声で話す機能の計画（段階 1〜4、完了）。仕様は `docs/spec.md` の「AI と話す」に移した
- `docs/plan-develop-interactive-planning.md`: AI と会話して旅行プランを立てる機能の計画（段階 1〜5、完了）。仕様は `docs/spec.md` の「AI と旅行プランを立てる」に移した
- `docs/plan-develop-tags.md`: 季節や楽しみ方のタグで場所を提案する機能の計画（段階 1〜3、完了）。仕様は `docs/spec.md` の「AI による地名の抽出とタグ付け」と「AI と話す」に移した
- `docs/plan-develop-chat-mode.md`: 画面とチャットが同じ「開いている旅行」を相手にするようにする計画（段階 1〜3、完了）。仕様は `docs/spec.md` の「AI と旅行プランを立てる」に移した
- `docs/plan-develop-smartphone.md`: スマホで使いやすくする計画（段階 1〜3、完了）。仕様は `docs/spec.md` の「Web ページの保存」と「スマホの画面」に、部品の名前は `docs/ui-components.md` に移した
- `docs/plan-develop-echo-cancel.md`: 読み上げ中でも声で話せるようにする実験と計画（段階 1〜4、完了）。声を見分ける基準を決めた実測もある。仕様は `docs/spec.md` の「AI と話す」に移した
