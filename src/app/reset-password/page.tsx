import Link from "next/link";
import { Suspense } from "react";
import { requireUser } from "@/lib/auth";
import { hasRecentRecoverySession } from "@/lib/password";
import { ResetPasswordForm } from "./reset-password-form";

// 再設定メールのリンク（/auth/confirm）から来て、新しいパスワードを決める画面。
export default function ResetPasswordPage() {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col gap-6 px-6 py-16">
      <h1 className="text-2xl font-semibold">新しいパスワード</h1>
      <Suspense fallback={<p className="text-sm text-zinc-500">読み込み中…</p>}>
        <ResetPasswordSection />
      </Suspense>
    </main>
  );
}

async function ResetPasswordSection() {
  const { supabase } = await requireUser();
  // ログインしたままの画面から、今のパスワードなしで変えられないようにする
  if (!(await hasRecentRecoverySession(supabase))) {
    return (
      <div className="flex flex-col gap-4">
        <p className="text-sm">
          この画面は、パスワード再設定のメールのリンクから開いてください。リンクの期限が切れている場合は、もう一度メールを送ってください。
        </p>
        <Link href="/forgot-password" className="text-sm underline">
          再設定のメールを送る
        </Link>
      </div>
    );
  }

  return <ResetPasswordForm />;
}
