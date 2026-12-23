import Link from "next/link";
import { Suspense } from "react";
import { ChangePasswordForm } from "./change-password-form";

// ログイン中のパスワード変更。ログインしていなければ proxy.ts が /login に送る。
export default function ChangePasswordPage({ searchParams }: PageProps<"/settings/password">) {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col gap-6 px-6 py-16">
      <h1 className="text-2xl font-semibold">パスワードの変更</h1>
      <Suspense>
        <Changed searchParams={searchParams} />
      </Suspense>
      <ChangePasswordForm />
      <Link href="/" className="text-sm underline">
        地図に戻る
      </Link>
    </main>
  );
}

async function Changed({ searchParams }: Pick<PageProps<"/settings/password">, "searchParams">) {
  const { changed } = await searchParams;
  if (changed !== "1") return null;
  return <p className="text-sm text-green-700 dark:text-green-400">パスワードを変えました。</p>;
}
