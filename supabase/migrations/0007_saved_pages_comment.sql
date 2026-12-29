-- 保存したページに、自由なコメント（メモ）を付ける。Supabase の SQL Editor で実行する。
-- 本番用とテスト用の両方の Supabase で実行する。
-- 実行してから新しいアプリの公開が終わるまでは、古いアプリはコメントを読み書きしないだけで、動きは変わらない。

alter table public.saved_pages
  add column comment text not null default '';
