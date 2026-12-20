-- 段階 3: 地図に出すための緯度経度。地名（title）からジオコーディングで求める。見つからなければ null。
alter table public.saved_pages
  add column lat double precision,
  add column lng double precision;
