import { createClient } from "@supabase/supabase-js";
import { getSupabaseEnv } from "@/lib/supabase/env";
import { previewPage } from "@/lib/preview-page";
import { parseHttpUrl } from "@/lib/saved-pages";

// Chrome 拡張のポップアップ用。保存はせず、AI が見つけた地名とタグを返す。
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

  const body = (await request.json().catch(() => null)) as { url?: unknown } | null;
  const url = parseHttpUrl(typeof body?.url === "string" ? body.url : "");
  if (!url) return Response.json({ error: "http / https のページだけ保存できます" }, { status: 400 });

  const result = await previewPage(supabase, url);
  if (!result.ok) return Response.json({ error: result.error }, { status: 422 });
  return Response.json({ title: result.title, related_places: result.related_places, tags: result.tags, tagOptions: result.tagOptions });
}
