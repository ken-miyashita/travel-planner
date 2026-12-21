-- 同じ URL を同じ人が二重に保存できないようにする。
-- すでに同じ URL が重なって入っていると、この SQL は失敗する。先に重なりを確かめて、不要な行を消してから実行する:
--   select user_id, url, count(*) from public.saved_pages group by user_id, url having count(*) > 1;
create unique index saved_pages_user_id_url_key on public.saved_pages (user_id, url);
