"use server";

import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { hasRecentRecoverySession, validateNewPassword } from "@/lib/password";

export type ResetPasswordState = { error?: string };

// 再設定メールのリンクで入ったセッションで、新しいパスワードを決める。決めたらログインし直してもらう。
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

  // メールのリンクから入ったセッションは、再設定に使ったらすぐ消す。
  // 残しておくと、1 時間のあいだ今のパスワードなしで変えられる状態が続くため。
  // パスワードが漏れたかもしれないので、scope: "global" で全部の端末（Chrome 拡張を含む）からログアウトさせる。
  // ほかの端末は、手元のアクセストークンの期限（Supabase の JWT expiry、標準 1 時間）が切れた時点でログインが切れる
  await supabase.auth.signOut({ scope: "global" });
  redirect("/login?reset=1");
}
