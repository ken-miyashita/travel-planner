import Link from "next/link";
import { headers } from "next/headers";
import { Suspense } from "react";
import { signOut } from "../actions";
import { requireUser } from "@/lib/auth";
import { getHome, MAX_HOME_NAME } from "@/lib/home";
import { ChangePasswordForm } from "./password/change-password-form";
import { DialogButton } from "./dialog";
import { HomeForm } from "./home/home-form";
import { IosShareGuide } from "./ios-share-guide";

// 設定画面: アカウント名（メールアドレス）の表示、自宅、パスワード変更、ログアウト。
export default function SettingsPage({ searchParams }: PageProps<"/settings">) {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col gap-6 px-6 py-16">
      <h1 className="text-2xl font-semibold">設定</h1>
      <Suspense fallback={<p className="text-zinc-500">読み込み中…</p>}>
        <Account searchParams={searchParams} />
      </Suspense>
      <Link href="/" className="text-sm underline">
        地図に戻る
      </Link>
    </main>
  );
}

async function Account({ searchParams }: Pick<PageProps<"/settings">, "searchParams">) {
  const { user } = await requireUser();
  const { changed } = await searchParams;
  const home = await getHome();
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const origin = host ? `${host.startsWith("localhost") ? "http" : "https"}://${host}` : "";
  return (
    <>
      {changed === "1" && <p className="text-sm text-green-700 dark:text-green-400">パスワードを変えました。</p>}
      <section className="flex flex-col gap-1">
        <h2 className="text-sm text-zinc-500">アカウント名（メールアドレス）</h2>
        <p className="break-all">{user.email}</p>
      </section>
      <HomeForm current={home?.name ?? null} maxLength={MAX_HOME_NAME} />
      <IosShareGuide origin={origin} />
      <div className="flex flex-col gap-3">
        <DialogButton label="パスワード変更" title="パスワードの変更">
          <ChangePasswordForm />
        </DialogButton>
        <DialogButton label="ログアウト" title="ログアウト">
          <form action={signOut} className="flex flex-col gap-4">
            <p className="text-sm">ログアウトしますか？</p>
            <button type="submit" className="button">
              ログアウトする
            </button>
          </form>
        </DialogButton>
      </div>
    </>
  );
}
