import { redirect } from "next/navigation";
import { connection } from "next/server";
import { createClient } from "./supabase/server";

// ログイン中のユーザーを返す。ログインしていなければ /login に送る。
// サーバー関数やデータの読み書きの前に必ず呼び、ブラウザ側の表示だけに頼らない。
export async function requireUser() {
  // Supabase はトークンの期限確認で Date.now() を使う。事前レンダリング中に呼ばれないよう、
  // ここから先はリクエストのたびに動かすと Next.js に伝える。
  await connection();
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) redirect("/login");
  return { supabase, user: data.user };
}
