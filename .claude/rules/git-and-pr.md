# ブランチとプルリクエストの決まり

## リポジトリ

- GitHub: `ken-miyashita/travel-planner`（公開）。デフォルトブランチは `main`
- 公開リポジトリなので、コード・`docs/`・テーブル定義・コミットの作者名は、誰でも見られる前提で書く

## main とマージ

- `main` には直接書き込まない。`main` はブランチ保護で守っていて、プルリクエスト経由でしか変えられない（管理者にも適用）
- 作業はブランチを切ってプルリクエストにする
- マージは人が GitHub の画面でする。Claude はマージしない（`.claude/settings.json` で `gh pr merge` を禁じている）
- 強制 push はしない
- マージしたブランチは、GitHub が自動で消す

## 外部の人への守り

公開リポジトリなので、誰でもコードを読み、フォークしてプルリクエストを出せる。読まれるのはよいが、外部の人のプルリクエストで CI やプレビューを動かさず、`main` も変えさせない。

- 書き込み権限があるのは本人だけ。外部の人は push もマージもできない
- CI（`.github/workflows/ci.yml`）は、フォークからのプルリクエストでは動かさない（ジョブの `if` で止める）。あわせて、GitHub の Settings → Actions → General で「Require approval for all external contributors」にしている（二重の守り）
- Vercel は、プロジェクトの Settings → Security の「Git Fork Protection」をオンにしていて、フォークからのデプロイには承認がいる
- Claude Code の自動修正（`.github/workflows/claude.yml`）は、本人が `claude` ラベルを付けたときだけ動く。外部の人が書いた Issue には、ラベルを付ける前に中身を読む
- 外部の人のプルリクエストは、承認もマージもせずに閉じてよい

## 秘密情報

- API キーなどの秘密情報は、絶対にコミットしない（`.env*` は `.gitignore` で除外している）
- 秘密情報の置き場所は `environments.md` を見る

## 手元での進め方

手元で人と対話しながら作業するときの決まり。GitHub Actions の中で Issue を直すとき（`automation.md`）は対象外。

- 作業は段階に分け、各段階を始める前に何をするかを示して、人の承認をもらう
- 段階が終わったら、結果を人に確かめてもらってから、次の段階に進む。承認なしに次の段階へ進まない
- 人が画面で操作する手順は、1 つずつ説明する
