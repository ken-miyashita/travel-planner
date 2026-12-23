"use server";

import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { hasRecentRecoverySession, validateNewPassword } from "@/lib/password";

export type ResetPasswordState = { error?: string };

// 再設定メールのリンクで入ったセッションで、新しいパスワードを決める。
export async function resetPassword(
  _prev: ResetPasswordState,
  formData: FormData,
): Promise<ResetPasswordState> {
  const { supabase } = await requireUser();

  // 画面だけでなくここでも、メールのリンクから入ったばかりのセッションかを確かめる
  if (!(await hasRecentRecoverySession(supabase))) {
    return { error: "リンクの期限が切れています。もう一度、再設定のメールを送ってください" };
  }

  const password = String(formData.get("password") ?? "");
  const confirm = String(formData.get("confirm") ?? "");
  const invalid = validateNewPassword(password, confirm);
  if (invalid) return { error: invalid };

  const { error } = await supabase.auth.updateUser({ password });
  if (error) {
    if (error.code === "same_password") return { error: "今と同じパスワードは使えません" };
    if (error.code === "weak_password") {
      return { error: "このパスワードは弱すぎます。長くするか、記号や数字を混ぜてください" };
    }
    return { error: "パスワードを変えられませんでした。時間をおいてもう一度試してください" };
  }

  redirect("/");
}
