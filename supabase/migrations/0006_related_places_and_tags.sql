-- タグで場所を提案する機能の段階 1（docs/plan-develop-tags.md）。Supabase の SQL Editor で実行する。
-- 本番用とテスト用の両方の Supabase で実行する。
-- 実行してから新しいアプリの公開が終わるまでは、ページを保存・編集しない
-- （古いアプリが、地名を新しい tags の列に書いてしまう）。

-- 途中で失敗したときに半端な形で残らないよう、まとめて実行する
begin;

-- 今までの「タグ」の中身は、ページに出てくる地名だった。名前を「関連地名」に変える（データはそのまま）
alter table public.saved_pages rename column tags to related_places;

-- 季節（春・夏・秋・冬・通年）や楽しみ方（温泉・ハイキングなど）のタグ
alter table public.saved_pages
  add column tags text[] not null default '{}',
  add column tagged_at timestamptz; -- タグを付けた日時。null ならまだ付けていない（合うタグがなかったときは、日時だけ入る）

commit;
