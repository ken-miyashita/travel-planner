import Link from "next/link";
import { Suspense } from "react";
import { listAllPlans, listTrips } from "@/lib/trips";
import { TripList } from "./trip-list";

// 旅行一覧画面: 保存した旅行と、そのプランを並べる。「検討」で地図画面に戻り、その旅行を話題にする。
export default function TripsPage() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 px-6 py-12">
      <Link href="/" className="text-sm underline">
        ← 地図に戻る
      </Link>
      <Suspense fallback={<p className="text-zinc-500">読み込み中…</p>}>
        <TripsSection />
      </Suspense>
    </main>
  );
}

async function TripsSection() {
  const [trips, plans] = await Promise.all([listTrips(), listAllPlans()]);
  return (
    <section className="flex flex-col gap-3">
      <h1 className="text-2xl font-semibold">
        旅行一覧
        {trips.length > 0 && <span className="ml-1 text-base font-normal text-zinc-500">（{trips.length} 件）</span>}
      </h1>
      {trips.length === 0 ? (
        <p className="text-zinc-500">まだ旅行はありません。地図の画面のメニューの「新規の旅行」を押すか、AI チャットで「金沢に 2 泊 3 日で旅行したい」のように話すと作れます。</p>
      ) : (
        <TripList trips={trips} plans={plans} />
      )}
    </section>
  );
}
