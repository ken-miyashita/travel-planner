import { createBrowserClient } from "@supabase/ssr";
import { getSupabaseEnv } from "./env";

// ブラウザ（Client Component）から使う Supabase クライアント。
export function createClient() {
  const env = getSupabaseEnv();
  if (!env) throw new Error("Supabase の環境変数が設定されていません");
  return createBrowserClient(env.url, env.publishableKey);
}
