import Link from "next/link";
import { Suspense } from "react";
import { ForgetOpenTrip } from "./forget-open-trip";
import { LoginForm } from "./login-form";

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col gap-6 px-6 py-16">
      <h1 className="text-2xl font-semibold">旅行プランナー</h1>
      <Suspense>
        <ResetDone searchParams={searchParams} />
      </Suspense>
      <ForgetOpenTrip />
      <LoginForm>
        <Suspense>
          <NextField searchParams={searchParams} />
        </Suspense>
      </LoginForm>
      <Link href="/forgot-password" className="text-sm underline">
        パスワードを忘れた場合
      </Link>
    </main>
  );
}

// ログインしたあとに戻る場所（proxy.ts が付ける）。許すかどうかは、ログインの処理で確かめる
async function NextField({ searchParams }: Pick<PageProps<"/login">, "searchParams">) {
  const { next } = await searchParams;
  return typeof next === "string" ? <input type="hidden" name="next" value={next} /> : null;
}

// パスワードの再設定（/reset-password）が済んで、ここに戻ってきたときに出す
async function ResetDone({ searchParams }: Pick<PageProps<"/login">, "searchParams">) {
  const { reset } = await searchParams;
  if (reset !== "1") return null;
  return (
    <p className="text-sm text-green-700 dark:text-green-400">
      パスワードを変えました。ほかの端末や Chrome 拡張もログアウトしたので、新しいパスワードでログインし直してください。
    </p>
  );
}
