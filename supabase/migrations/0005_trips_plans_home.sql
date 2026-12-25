-- AI と会話して旅行プランを立てる機能の段階 2（docs/plan-develop-interactive-planning.md）。
-- 旅行（trips）・プラン（plans）・自宅（user_settings）。Supabase の SQL Editor で実行する。
-- 本番用とテスト用の両方の Supabase で実行する。

-- 旅行: 「北陸旅行」のような旅行そのもの
create table public.trips (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 100),
  status text not null default 'planning' check (status in ('planning', 'visited')),
  -- 出発地点（ふつうは自宅。「今回は大阪駅から」なら、その旅行だけ変える）
  origin_name text not null check (char_length(origin_name) between 1 and 100),
  origin_lat double precision not null,
  origin_lng double precision not null,
  when_text text check (char_length(when_text) <= 100), -- 日付や時期（「11 月の連休」など）。なければ null
  places text[] not null default '{}', -- 回りたい場所（saved_pages.title の地名）
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index trips_user_id_updated_at_idx on public.trips (user_id, updated_at desc);

-- プラン: その旅行の回り方の案。日ごとの予定（回る場所・移動の区間・泊まる場所・経路の点）は
-- 形が深いので jsonb にまとめて持つ。形はアプリ側（src/lib/plan-schema.ts）で確かめてから書く
create table public.plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  trip_id uuid not null references public.trips (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 100),
  status text not null default 'draft' check (status in ('draft', 'decided')),
  days jsonb not null default '[]' check (jsonb_typeof(days) = 'array'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index plans_trip_id_idx on public.plans (trip_id, created_at);

-- 1 つの旅行で「決定」にできるプランは 1 つだけ
create unique index plans_one_decided_per_trip on public.plans (trip_id) where status = 'decided';

-- 自宅などの、本人ごとの設定。自宅は最寄り駅か市区町村くらいの粒度で持つ（住所までは持たない）
create table public.user_settings (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  home_name text check (char_length(home_name) between 1 and 100),
  home_lat double precision,
  home_lng double precision,
  updated_at timestamptz not null default now(),
  -- 自宅は、名前と緯度経度をそろえて持つか、どれも持たないか
  check ((home_name is null) = (home_lat is null) and (home_lat is null) = (home_lng is null))
);

-- ログインした人にテーブルを使う権限を与える（新しい Supabase プロジェクトでは自動では付かない）
grant select, insert, update, delete on public.trips to authenticated;
grant select, insert, update, delete on public.plans to authenticated;
grant select, insert, update, delete on public.user_settings to authenticated;

-- 本人のデータだけを読み書きできるようにする
alter table public.trips enable row level security;
alter table public.plans enable row level security;
alter table public.user_settings enable row level security;

create policy "本人のみ参照" on public.trips
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "本人のみ追加" on public.trips
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "本人のみ更新" on public.trips
  for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "本人のみ削除" on public.trips
  for delete to authenticated using ((select auth.uid()) = user_id);

-- プランは、本人の旅行にだけ付けられる（他人の旅行の id を指定しても入らない）
create policy "本人のみ参照" on public.plans
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "本人のみ追加" on public.plans
  for insert to authenticated with check (
    (select auth.uid()) = user_id
    and exists (select 1 from public.trips t where t.id = trip_id and t.user_id = (select auth.uid()))
  );
create policy "本人のみ更新" on public.plans
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and exists (select 1 from public.trips t where t.id = trip_id and t.user_id = (select auth.uid()))
  );
create policy "本人のみ削除" on public.plans
  for delete to authenticated using ((select auth.uid()) = user_id);

create policy "本人のみ参照" on public.user_settings
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "本人のみ追加" on public.user_settings
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "本人のみ更新" on public.user_settings
  for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "本人のみ削除" on public.user_settings
  for delete to authenticated using ((select auth.uid()) = user_id);
