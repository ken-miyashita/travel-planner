-- 段階 4: ページの中身（AI の地名抽出と要約に使う）と、場所ごとの AI 要約。

alter table public.saved_pages
  add column page_title text,                         -- 元ページの <title>
  add column page_text text,                          -- 元ページの本文（要約に使う）
  add column image_urls text[] not null default '{}'; -- 元ページの写真の URL（コピーはせず参照する）

-- 場所（saved_pages.title）ごとの要約。元になったページが変わったら作り直す。
create table public.place_summaries (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  place text not null,
  summary text not null,
  source_key text not null, -- 要約の元にしたページの id と更新日時から作る。変わっていれば作り直す
  updated_at timestamptz not null default now(),
  primary key (user_id, place)
);

grant select, insert, update, delete on public.place_summaries to authenticated;

alter table public.place_summaries enable row level security;

create policy "本人のみ参照" on public.place_summaries
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "本人のみ追加" on public.place_summaries
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "本人のみ更新" on public.place_summaries
  for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "本人のみ削除" on public.place_summaries
  for delete to authenticated using ((select auth.uid()) = user_id);
