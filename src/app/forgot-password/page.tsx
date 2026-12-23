import Link from "next/link";
import { Suspense } from "react";
import { ForgotPasswordForm } from "./forgot-password-form";

// パスワードを忘れたとき: 再設定のメールを送る。ログインしていなくても開ける（proxy.ts）。
export default function ForgotPasswordPage({ searchParams }: PageProps<"/forgot-password">) {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col gap-6 px-6 py-16">
      <h1 className="text-2xl font-semibold">パスワードの再設定</h1>
      <Suspense>
        <LinkError searchParams={searchParams} />
      </Suspense>
      <ForgotPasswordForm />
      <Link href="/login" className="text-sm underline">
        ログインに戻る
      </Link>
    </main>
  );
}

// /auth/confirm でリンクを確かめられなかったときに出す
async function LinkError({ searchParams }: Pick<PageProps<"/forgot-password">, "searchParams">) {
  const { error } = await searchParams;
  if (error !== "link") return null;
  return (
    <p className="text-sm text-red-700 dark:text-red-400">
      リンクを確かめられませんでした。期限が切れているか、メールを頼んだのとは別のブラウザで開いた可能性があります。もう一度メールを送り、同じブラウザで開いてください。
    </p>
  );
}
