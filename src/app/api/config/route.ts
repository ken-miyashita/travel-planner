import { getSupabaseEnv } from "@/lib/supabase/env";

// Chrome 拡張が Supabase にログインするための公開情報（URL と Publishable key。どちらも公開してよい値）
export async function GET() {
  const env = getSupabaseEnv();
  if (!env) return Response.json({ error: "サーバーの Supabase 設定がありません" }, { status: 500 });
  return Response.json({ supabaseUrl: env.url, supabasePublishableKey: env.publishableKey });
}
