import { createClient } from "@supabase/supabase-js";
import { getSupabaseEnv } from "@/lib/supabase/env";
import { savePage } from "@/lib/save-page";
import { parseHttpUrl, parseTags } from "@/lib/saved-pages";
import { tagAfterSave } from "@/lib/tag-pages";

// Chrome 拡張からの保存。拡張は Supabase に直接ログインし、そのアクセストークンを
// Authorization: Bearer で送ってくる。トークンの本人として Supabase に書き込むので、
// 行レベルセキュリティがそのまま効く。
export async function POST(request: Request) {
  const env = getSupabaseEnv();
  if (!env) return Response.json({ error: "サーバーの Supabase 設定がありません" }, { status: 500 });

  const token = request.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1];
  if (!token) return Response.json({ error: "ログインしていません" }, { status: 401 });

  const supabase = createClient(env.url, env.publishableKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data.user) return Response.json({ error: "ログインの期限が切れています" }, { status: 401 });

  const body = (await request.json().catch(() => null)) as {
    url?: unknown;
    title?: unknown;
    related_places?: unknown;
    comment?: unknown;
    tags?: unknown;
  } | null;
  const url = parseHttpUrl(typeof body?.url === "string" ? body.url : "");
  if (!url) return Response.json({ error: "http / https のページだけ保存できます" }, { status: 400 });

  const result = await savePage(supabase, data.user.id, {
    url,
    title: typeof body?.title === "string" ? body.title.trim() : "",
    related_places: typeof body?.related_places === "string" ? parseTags(body.related_places) : [],
    ...(typeof body?.comment === "string" && body.comment.trim() ? { comment: body.comment.trim() } : {}),
    // 拡張のポップアップで人が確かめたタグ。なければ、保存のあとで AI が付ける
    ...(Array.isArray(body?.tags) ? { tags: parseTags(body.tags.filter((t): t is string => typeof t === "string").join(",")) } : {}),
  });
  if (!result.ok) return Response.json({ error: result.error }, { status: result.duplicate ? 409 : 422 });
  if (!Array.isArray(body?.tags)) tagAfterSave(supabase, url);
  return Response.json({ title: result.title, related_places: result.related_places }, { status: 201 });
}
