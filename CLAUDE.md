# CLAUDE.md

このファイルは、このリポジトリで作業する Claude Code (claude.ai/code) 向けのガイドです。

## プロジェクトの状況

`docs/dev-plan.md` の段階 1（土台づくり）を進めている。テストの仕組みはまだない。

## コマンド

- `npm run dev`: 開発サーバー（http://localhost:3000）
- `npm run build`: 本番ビルド（型チェックも含む）
- `npm run lint`: ESLint

## 構成

- Next.js 16（App Router、`src/app/`）。`next.config.ts` で Cache Components を有効にしているので、リクエストごとのデータ（`cookies()`、`connection()`、キャッシュしない fetch など）を読むコンポーネントは `<Suspense>` で囲む
- Supabase クライアントは `src/lib/supabase/`。サーバー側は `server.ts`、ブラウザ側は `client.ts`、環境変数の読み取りは `env.ts`
- 環境変数は `.env.example` を `.env.local` にコピーして値を入れる。Vercel では同じ名前の環境変数をプロジェクト設定に入れる

## Next.js について

@AGENTS.md

## 仕様

アプリの仕様は `docs/spec.md` にあります。仕様が変わったら、このファイルではなく `docs/spec.md` を更新してください。

@docs/spec.md

## 技術スタック

使う技術は `docs/tech-stack.md` にあります。技術を変えたら `docs/tech-stack.md` を更新してください。

@docs/tech-stack.md

## 実装計画

実装は `docs/dev-plan.md` の段階に沿って進めます。計画を変えたら `docs/dev-plan.md` を更新してください。

@docs/dev-plan.md

## リポジトリ

- GitHub: `ken-miyashita/travel-planner`（非公開）、デフォルトブランチは `main`
