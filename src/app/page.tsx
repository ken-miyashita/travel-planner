import { Suspense } from "react";
import { SupabaseStatus } from "./supabase-status";

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 px-6 py-16">
      <h1 className="text-3xl font-semibold">旅行プランナー</h1>
      <p className="text-zinc-600 dark:text-zinc-400">
        段階 1（土台づくり）の確認用ページです。
      </p>
      <Suspense fallback={<p className="text-zinc-500">Supabase: 確認中…</p>}>
        <SupabaseStatus />
      </Suspense>
    </main>
  );
}
