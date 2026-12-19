import { connection } from "next/server";
import { getSupabaseEnv } from "@/lib/supabase/env";

type Status =
  | { kind: "not-configured" }
  | { kind: "ok" }
  | { kind: "error"; message: string };

async function checkSupabase(): Promise<Status> {
  const env = getSupabaseEnv();
  if (!env) return { kind: "not-configured" };
  try {
    const res = await fetch(`${env.url}/auth/v1/health`, {
      headers: { apikey: env.publishableKey },
      cache: "no-store",
    });
    if (!res.ok) return { kind: "error", message: `HTTP ${res.status}` };
    return { kind: "ok" };
  } catch (e) {
    return { kind: "error", message: e instanceof Error ? e.message : String(e) };
  }
}

// Supabase につながるかを、リクエストのたびに確かめて表示する。
export async function SupabaseStatus() {
  await connection();
  const status = await checkSupabase();

  if (status.kind === "ok") {
    return <p className="text-green-700 dark:text-green-400">Supabase: 接続できています</p>;
  }
  if (status.kind === "not-configured") {
    return (
      <p className="text-amber-700 dark:text-amber-400">
        Supabase: 環境変数（NEXT_PUBLIC_SUPABASE_URL、NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY）が未設定です
      </p>
    );
  }
  return (
    <p className="text-red-700 dark:text-red-400">
      Supabase: 接続できません（{status.message}）
    </p>
  );
}
