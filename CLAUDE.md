# CLAUDE.md

このファイルは、このリポジトリで作業する Claude Code (claude.ai/code) 向けのガイドです。

## プロジェクトの状況

MVP（`docs/plan-develop-mvp.md` の段階 1〜5）は実装済みで `main` に入っている。開発の自動化（`docs/plan-develop-automation.md` の段階 1〜7）も完了した。これからは、直したい点を GitHub Issues に書き、`claude` ラベルを付けたものを GitHub Actions の中の Claude Code が直してプルリクエストにする。後回しにした見直しは Issue #9〜#14 にある。

## コマンド

- `npm run dev`: 開発サーバー（http://localhost:3000）
- `npm run build`: 本番ビルド（型チェックも含む）
- `npm run lint`: ESLint
- `npm test`: テスト（Vitest）。`npm run test:watch` で変更のたびに動かす
- `npm run build:extension`: Chrome 拡張を `extension/dist/` にビルド（`tsc -p extension`）。Chrome の拡張機能ページで「パッケージ化されていない拡張機能を読み込む」から `extension/` フォルダを選ぶ

## 構成

- テストは Vitest。テストのファイルは対象のすぐ隣に `*.test.ts` で置く（例: `src/lib/save-page.test.ts`）。外部のサービス（Claude API・Google Maps・Supabase・元ページの取得）は `vi.mock` などでモックにし、API キーなしで動くようにする。コードを変えたら、それに合わせてテストも足すか直す
- プルリクエストと `main` への push のたびに、GitHub Actions（`.github/workflows/ci.yml`）が lint・テスト・ビルド・拡張のビルドを動かす。アプリの API キーは渡していない
- Issue に `claude` ラベルが付くと、GitHub Actions（`.github/workflows/claude.yml`）の中で Claude Code が動き、Issue を直してプルリクエストを作る。そこでもこのファイルが読まれる。直したら lint・テスト・ビルドを通してからプルリクエストにし、マージはしない
- Next.js 16（App Router、`src/app/`）。`next.config.ts` で Cache Components を有効にしているので、リクエストごとのデータ（`cookies()`、`connection()`、キャッシュしない fetch など）を読むコンポーネントは `<Suspense>` で囲む
- Supabase クライアントは `src/lib/supabase/`。サーバー側は `server.ts`、ブラウザ側は `client.ts`、環境変数の読み取りは `env.ts`
- ログインは Supabase Auth のメールとパスワード。`src/proxy.ts` が cookie のセッションを更新し、未ログインなら `/login` に送る。データを読み書きする前には必ず `src/lib/auth.ts` の `requireUser()` を呼ぶ
- データベースのテーブルは `supabase/migrations/` の SQL で定義する。Supabase の SQL Editor で手で実行する（CLI は使っていない）。行レベルセキュリティで本人のデータだけを読み書きできるようにしている
- 地図は `src/app/saved-pages-map.tsx`（Client Component）。`@vis.gl/react-google-maps` でピンを立て、`@googlemaps/markerclusterer` で近くのピンをまとめる
- 緯度経度は、保存・更新のときにサーバー側で地名（title）から求める（`src/lib/geocode.ts`、Geocoding API）。見つからなければ null のまま保存し、地図には出さない
- Google Maps のキーは 2 つに分ける。ブラウザ用 `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY`（Maps JavaScript API、リファラー制限）と、サーバー用 `GOOGLE_MAPS_SERVER_API_KEY`（Geocoding API）
- 保存時は、サーバーが元ページを取ってきて本文と写真の URL を取り出す（`src/lib/fetch-page.ts`。内部ネットワークのアドレスには接続しない）。地名やタグが空なら Claude が本文から決める（`src/lib/ai.ts`、モデルは `claude-haiku-5-5`、構造化出力）
- 地図のピンと概要ページ（`/places/[place]`）は、同じ地名（title）のページを 1 つの場所として扱う。概要の AI 要約は `place_summaries` テーブルに保存し、元のページが変わったときだけ作り直す（`src/lib/place-summary.ts`）
- 写真はコピーせず、元サイトの画像 URL をそのまま表示して出典リンクを添える
- 保存処理の本体は `src/lib/save-page.ts`。画面のフォーム（`src/app/actions.ts`）と Chrome 拡張用の API（`src/app/api/pages/route.ts`）の両方から使う
- Chrome 拡張（`extension/`、Manifest V3、TypeScript を tsc でそのまま出力）は Supabase に直接ログインし、アクセストークンを `Authorization: Bearer` で `/api/pages` に送る。API はそのトークンの本人として Supabase に書くので、行レベルセキュリティがそのまま効く。`/api/*` は `proxy.ts` のログイン転送の対象外で、各 Route Handler がトークンを確かめる
- 環境変数は `.env.example` を `.env.local` にコピーして値を入れる。Vercel では同じ名前の環境変数をプロジェクト設定に入れる

## Next.js について

@AGENTS.md

## 仕様

アプリの仕様は `docs/spec.md` にあります。仕様が変わったら、このファイルではなく `docs/spec.md` を更新してください。

@docs/spec.md

## 技術スタック

使う技術は `docs/tech-stack.md` にあります。技術を変えたら `docs/tech-stack.md` を更新してください。

@docs/tech-stack.md

## 実装計画（現在）

今の作業は `docs/plan-develop-automation.md` の計画に沿って進めます。計画を変えたら `docs/plan-develop-automation.md` を更新してください。

@docs/plan-develop-automation.md

## リポジトリ

- GitHub: `ken-miyashita/travel-planner`（公開）、デフォルトブランチは `main`
- `main` はブランチ保護で守っていて、プルリクエスト経由でしか変えられない（管理者にも適用）。作業はブランチを切ってプルリクエストにし、マージは本人が GitHub の画面でする
- 公開リポジトリなので、API キーなどの秘密情報は絶対にコミットしない

## アーカイブ

完了した計画です。経緯を知りたいときだけ読んでください（自動では読み込みません）。

- `docs/plan-develop-mvp.md`: MVP の実装計画（段階 1〜5、完了）
