# 環境と秘密情報の決まり

## 3 つの環境

アプリが動く場所を 3 つに分け、それぞれに別の値を渡す。

| 環境 | 何をするか | 値の置き場所 | データベース |
|---|---|---|---|
| 本番 | ふだん使うアプリ（Vercel の Production。`https://travel.ken-system-design.com`） | Vercel の環境変数（Production） | 本番用 Supabase |
| プレビュー | プルリクエストごとに Vercel が作る版。本物の地図や AI を動かして、人が確かめる | Vercel の環境変数（Preview） | テスト用 Supabase |
| 自動テスト（GitHub Actions） | Claude Code が Issue を直す。プルリクエストごとに lint・テスト・ビルドを動かす | GitHub のシークレット | 使わない（モック） |
| 手元（`npm run dev`） | 人が Claude Code と対話しながら作り、動きを確かめる | `.env.local` | テスト用 Supabase（プレビューと同じ） |

手元で動かすときは、`.env.example` を `.env.local` にコピーして値を入れる。値は、下の表の「プレビュー」と同じにする。手元でも、まだマージしていないコードが動くので、本番のデータには触れさせない。ログインには、テスト用のアカウントを使う。

## 値ごとの置き場所

| 値 | 中身 | 本番 | プレビュー | 自動テスト |
|---|---|---|---|---|
| Claude Code の認証トークン | `claude setup-token` で作るサブスクリプションのトークン | ー | ー | GitHub のシークレット `CLAUDE_CODE_OAUTH_TOKEN` |
| `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase の接続先。ブラウザにも渡る値で、秘密ではない | 本番用 Supabase | テスト用 Supabase | いらない |
| ログインするユーザー | Supabase Auth のメールとパスワード | 本人のアカウント | テスト用のアカウント | いらない |
| `ANTHROPIC_API_KEY` | 地名の抽出と要約に使う Claude API のキー（秘密） | 本番と共通のキー | 本番と共通のキー | いらない |
| `GOOGLE_MAPS_SERVER_API_KEY` | Geocoding API・Places API (New)・Routes API・Cloud Text-to-Speech API・Cloud Speech-to-Text API のキー（秘密） | 本番と共通のキー | 本番と共通のキー | いらない |
| `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` | 地図表示のキー。ブラウザに渡るので、リファラー制限で守る | 本番と共通のキー | 本番と共通のキー | いらない |
| `NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID` | 地図の Map ID。秘密ではない。Google Maps Platform の「地図の管理」で、地図表示のキーと同じプロジェクトに作った ID（JavaScript・ベクター）。未設定なら Google の試用 ID（`DEMO_MAP_ID`）を使う（手元で空のままでも地図は出る） | 本番と共通の Map ID | 本番と共通の Map ID | いらない |

環境変数を足したり変えたりしたら、この表と `.env.example` も直す。Vercel・GitHub に値を入れるのは人がする。

## Supabase Auth の設定

本番用とテスト用の Supabase は別なので、Authentication の設定は両方に入れる。

| 設定 | 本番用 Supabase | テスト用 Supabase |
|---|---|---|
| URL Configuration の Redirect URLs（パスワード再設定メールの戻り先） | `https://travel.ken-system-design.com/**` | `https://travel-planner-*-ken-system-design.vercel.app/**` と `http://localhost:3000/**` |
| メールのテンプレート | 標準のまま（カスタム SMTP がないと変えられない） | 同じ |
| Email の Minimum password length | 8 | 8 |
| Email の Secure password change | オン | オン |

- Redirect URLs に `https://*.vercel.app/**` のような広い形を入れない。他人の Vercel のアプリにも再設定のリンクを渡せてしまう

## 本番のドメイン

- 本番は独自ドメイン `https://travel.ken-system-design.com`（お名前.com の DNS に、Vercel を指す CNAME を登録している）
- 以前の本番の URL `https://travel-planner-gray-five.vercel.app` は無効。Supabase の Redirect URLs にも、Chrome 拡張の接続先の許可にも入れない
- Chrome 拡張が接続できるのは、本番のドメインと `http://localhost:3000` だけ。Chrome の許可の書き方ではプレビュー版の URL だけを選んで許可できないので、プレビュー版にはつながない

## 決まり

- **自動テストにはアプリのキーを渡さない。** テストは外部のサービスをモックにするので、キーはいらない。Claude Code が自由にコードを動かせる場所に、キーを置かないで済む。GitHub のシークレットに入れるのは、Claude Code の認証トークンだけ
- **プレビューと手元は、本番と別のデータベース（テスト用 Supabase）を使う。** どちらも、まだマージしていないコードが動く。本番のデータには触れさせない
- **API のキー（Claude API と Google Maps）は、本番とプレビューで共通にする。** 運用を簡単にするため。その代わり、使いすぎで止まるように上限を決める
  - Claude API: Anthropic のコンソールで、月の使用額の上限を決めている（月 5 ドル）
  - Google Maps: サーバー用のキーは Geocoding API・Places API (New)・Routes API・Cloud Text-to-Speech API・Cloud Speech-to-Text API だけ、ブラウザ用のキーは Maps JavaScript API だけに制限している。ブラウザ用は `http://localhost:3000/*`・`https://travel.ken-system-design.com/*`・`https://*.vercel.app/*`（プレビュー版のため）を許可。Google Cloud の予算アラートは 10 ドルに対して 50%・90%・100% でメール。1 日の上限（割り当て）は、当分は無料トライアルなので入れていない。**有料に切り替える前に、必ず上限を設定する**（Issue #10）
- **秘密の値は、コード・ログ・プルリクエスト・Issue に出さない。** 人に値を見せてもらう必要もない。値が入っているかは、名前だけで確かめる
- `NEXT_PUBLIC_` で始まる値は、ブラウザに渡るので秘密にはできない。Supabase は行レベルセキュリティで、地図表示のキーはリファラー制限で守る
- プレビュー版には Vercel の認証（Vercel Authentication）がかかっていて、Vercel にログインしている人しか開けない
