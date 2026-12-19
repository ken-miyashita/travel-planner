-- 保存したページ。Supabase の SQL Editor で実行する。
create table public.saved_pages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  url text not null,
  title text not null,               -- 最も主な地名
  tags text[] not null default '{}', -- ページに出てくる地名
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index saved_pages_user_id_created_at_idx
  on public.saved_pages (user_id, created_at desc);

-- ログインした人にテーブルを使う権限を与える（新しい Supabase プロジェクトでは自動では付かない）
grant select, insert, update, delete on public.saved_pages to authenticated;

-- 本人のデータだけを読み書きできるようにする
alter table public.saved_pages enable row level security;

create policy "本人のみ参照" on public.saved_pages
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "本人のみ追加" on public.saved_pages
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "本人のみ更新" on public.saved_pages
  for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "本人のみ削除" on public.saved_pages
  for delete to authenticated using ((select auth.uid()) = user_id);
