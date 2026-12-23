"use server";

import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { validateNewPassword } from "@/lib/password";

export type ChangePasswordState = { error?: string };

// ログイン中に、今のパスワードを確かめてから新しいパスワードに変える。
export async function changePassword(
  _prev: ChangePasswordState,
  formData: FormData,
): Promise<ChangePasswordState> {
  const { supabase, user } = await requireUser();
  if (!user.email) return { error: "このアカウントではパスワードを変えられません" };

  const current = String(formData.get("current") ?? "");
  const password = String(formData.get("password") ?? "");
  const confirm = String(formData.get("confirm") ?? "");
  if (!current) return { error: "今のパスワードを入れてください" };
  const invalid = validateNewPassword(password, confirm);
  if (invalid) return { error: invalid };

  // 今のパスワードでもう一度サインインして本人か確かめる。
  // ログインしたままの画面を誰かに触られても、今のパスワードを知らなければ変えられない。
  // 失敗しても今のセッションは残る。成功すると新しいセッションになり、Supabase の
  // 「最近ログインした人だけ変更できる」設定（Secure password change）にも通る。
  const { error: signInError } = await supabase.auth.signInWithPassword({
    email: user.email,
    password: current,
  });
  if (signInError) return { error: "今のパスワードが違います" };

  const { error } = await supabase.auth.updateUser({ password });
  if (error) {
    if (error.code === "same_password") return { error: "今と同じパスワードは使えません" };
    if (error.code === "weak_password") {
      return { error: "このパスワードは弱すぎます。長くするか、記号や数字を混ぜてください" };
    }
    return { error: "パスワードを変えられませんでした。時間をおいてもう一度試してください" };
  }

  redirect("/settings/password?changed=1");
}
