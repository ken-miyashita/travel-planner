# 旅行プランナー 技術スタック

`docs/spec.md` の仕様を、何で作るかをまとめたもの。

| 用途 | 採用する技術 |
|---|---|
| 言語 | TypeScript |
| Web アプリ本体 | Next.js（React） |
| データベース・認証 | Supabase |
| 地図表示・ジオコーディング（地名 → 緯度経度）・車の経路 | Google Maps Platform（車の経路は Routes API） |
| 電車の経路 | Transitous（公開されている無料の経路検索。非商用・ソース公開が条件） |
| ワンクリック保存 | Chrome 拡張機能（TypeScript） |
| Android の「共有」からの保存 | Web Share Target（ホーム画面に追加した Web アプリ。Service Worker は使わない） |
| 地名の抽出・要約 | Claude API |
| チャットの読み上げ | Google Cloud Text-to-Speech（Chirp 3: HD）。音声認識はブラウザ標準（Web Speech API）。iPad・iPhone だけ Google Cloud Speech-to-Text |
| 公開先（ホスティング） | Vercel |
| テスト | Vitest |
| 自動チェック（CI） | GitHub Actions |

## 選んだ理由
- 普段 TypeScript と React を使っているため、サーバー側も含めて Next.js にそろえる
- Google Maps なら、地図表示と地名からの位置の割り出しを同じサービスでまかなえる
- Vercel は Next.js と相性がよく、公開の手間が少ない
- Vitest は Next.js の手引きでも案内されていて、TypeScript と `@/` のパスをそのまま扱える

## サーバー構成
- 自分で管理するサーバーは持たない
- Next.js のアプリ本体は Vercel、データベースと認証は Supabase のクラウドで動かす
- Chrome 拡張はブラウザの中で動き、保存するときに Vercel 上のアプリを呼ぶ
- 地名の抽出と要約は、Vercel 上のアプリから Claude API を呼ぶ

## 費用メモ（2026 年 12 月時点の確認。料金は変わるので、使い始める前に各サービスの公式ページで確かめる）

| サービス | 無料で使える範囲 | 注意点 |
|---|---|---|
| Vercel（Hobby プラン） | 無料。高速データ転送 月 100GB、関数の呼び出し 月 100 万回まで | 商用利用は不可（個人用なら問題なし） |
| Supabase（Free プラン） | 無料。データベース 500MB、ファイル保存 1GB、月間アクティブユーザー 5 万人まで | 1 週間使わないと、プロジェクトが一時停止されることがある |
| Google Maps Platform | 地図表示 月 1 万回、ジオコーディング 月 1 万回まで無料 | 超えた分は、地図表示が 1,000 回あたり約 7 ドル、ジオコーディングが 1,000 回あたり約 5 ドル。クレジットカードの登録が必要。Google Cloud で予算アラートや上限を設定しておく |
| Google Cloud Speech-to-Text（iPad・iPhone の聞き取り） | 月 60 分まで無料（V1 の標準モデル） | 超えた分は 1 分あたり 0.024 ドル。声が入った部分だけを送る |
| Claude API | 無料枠は基本なし（新規登録時に少額の試用クレジットがあることもある）。Max・Ultra・Team プランには月ごとの API クレジットが付くが、Pro プランには付かない | 使っている Pro プランでは、API はサブスクリプションとは別に登録し、使った分だけ払う（少額を前払いで入れる）。Anthropic の開発者向けコンソールで登録する |

- 個人で使う範囲なら、Vercel・Supabase・Google Maps は無料枠に収まる見込み
- 費用がかかるのは主に Claude API。保存 1 回につき地名抽出と要約を呼ぶ程度なので、軽いモデルを選べば月数ドル程度と見込む。使い始めてから実際の金額を見て判断する
