"use server";

import { headers } from "next/headers";
import { createClient } from "@/lib/supabase/server";

export type ForgotPasswordState = { error?: string; sent?: boolean };

// パスワード再設定のメールを送る。
// アドレスが登録されているかどうかは、画面の表示からは分からないようにする（いつも「送りました」と出す）。
export async function requestPasswordReset(
  _prev: ForgotPasswordState,
  formData: FormData,
): Promise<ForgotPasswordState> {
  const email = String(formData.get("email") ?? "").trim();
  if (!email) return { error: "メールアドレスを入れてください" };

  // メールのリンクの戻り先。Supabase の Redirect URLs に入っていない URL は Supabase 側で使われない
  const origin = (await headers()).get("origin");
  if (!origin) return { error: "メールを送れませんでした。時間をおいてもう一度試してください" };

  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${origin}/auth/confirm`,
  });
  // 送れなかった理由（送りすぎの制限など）はサーバーのログにだけ残す。アドレスは出さない
  if (error) console.error("パスワード再設定メールを送れませんでした:", error.code ?? error.message);

  return { sent: true };
}
