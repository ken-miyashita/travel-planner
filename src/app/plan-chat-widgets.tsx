"use client";

import {
  comparisonHeaders,
  comparisonRows,
  formatDuration,
  formatLength,
  formatRating,
  formatYen,
  mainPlanOf,
  type LodgingOption,
  type Plan,
  type TransportOption,
  type Trip,
} from "@/lib/plan";
import type { ChatWidget } from "@/lib/plan-events";
import { pickLodgingText, pickTransportText } from "@/lib/pick-text";
import { SAMPLE_TRANSPORT_OPTIONS } from "@/lib/plan-sample";
import { MessageBubble } from "./message-bubble";
import { TripStatusBadge } from "./plan-content";
import { usePlans } from "./plans";

// 会話欄に出す、プラン作りの部品（docs/ui-components.md）: 交通案カード・比較表・旅行一覧。

const PICK_LABEL = "flex-none text-xs font-medium text-blue-700 dark:text-blue-300";

// 交通案カード: AI が出す交通手段の案 1 つ。onPick があれば、カード全体を押して選べる
export function TransportOptionCard({
  option,
  mark,
  chosen,
  onPick,
}: {
  option: TransportOption;
  mark: string;
  chosen: boolean;
  onPick?: () => void;
}) {
  const body = (
    <span className="min-w-0">
      <span className="block font-semibold">
        {mark} {option.label}
      </span>
      <span className="block text-xs text-zinc-600 dark:text-zinc-400">
        {formatDuration(option.minutes)} ・ {formatYen(option.yen)}（目安）
      </span>
    </span>
  );
  const box = `rounded-lg px-3 py-2 ${chosen ? "border-2 border-zinc-900 dark:border-zinc-100" : "border border-zinc-300 dark:border-zinc-700"}`;
  if (!onPick) return <div className={box}>{body}</div>;
  return (
    <button type="button" onClick={onPick} className={`flex w-full items-center justify-between gap-2 text-left hover:bg-zinc-50 dark:hover:bg-zinc-900 ${box}`}>
      {body}
      <span className={PICK_LABEL}>これにする</span>
    </button>
  );
}

// 宿の候補カード: 泊まる地域のまわりの宿 1 つ。番号は、地図の宿の候補マークと同じ。
// 中に Google マップへのリンクがあるので、カード全体ではなくボタンで選ぶ
export function LodgingOptionCard({ option, mark, onPick }: { option: LodgingOption; mark: number; onPick?: () => void }) {
  return (
    <div className="flex items-start gap-2 rounded-lg border border-zinc-300 px-3 py-2 dark:border-zinc-700">
      <span className="flex h-5 w-5 flex-none items-center justify-center rounded-full bg-emerald-700 text-xs font-bold text-white">{mark}</span>
      <div className="min-w-0">
        <div className="font-semibold">{option.name}</div>
        <div className="text-xs text-zinc-600 dark:text-zinc-400">
          {formatRating(option.rating, option.ratingCount)} ・{" "}
          <a href={option.url} target="_blank" rel="noreferrer" className="narrow:inline-block narrow:py-2 text-blue-700 underline dark:text-blue-300">
            Google マップで見る
          </a>
        </div>
      </div>
      {onPick && (
        <button type="button" onClick={onPick} className={`narrow:min-h-11 ml-auto self-center rounded-full px-2 py-1 hover:bg-blue-50 dark:hover:bg-blue-950 ${PICK_LABEL}`}>
          この宿にする
        </button>
      )}
    </div>
  );
}

// 比較表: プランを並べて比べる。ふつうは同じ旅行のプランどうし。旅行をまたぐときは、見出しに旅行の名前も出す。
// 「地図に出す」で、そのプランをプランカードと地図に出す
export function PlanComparisonTable({
  trips,
  plans,
  shownId,
  onShow,
}: {
  trips: Trip[];
  plans: Plan[];
  shownId: string | null;
  onShow: (id: string) => void;
}) {
  const headers = comparisonHeaders(trips, plans);
  const rows = comparisonRows(plans);
  const cell = "border-b border-zinc-200 px-2 py-1.5 text-left align-top dark:border-zinc-800";
  const shownCell = "bg-amber-50 dark:bg-amber-950";
  return (
    <div className="overflow-x-auto rounded-lg border border-zinc-200 dark:border-zinc-800">
      <table className="w-full border-collapse text-xs">
        <thead>
          <tr>
            <th className={cell}>
              <span className="sr-only">項目</span>
            </th>
            {plans.map((p, i) => (
              <th key={p.id} scope="col" className={`${cell} font-semibold ${p.id === shownId ? shownCell : ""}`}>
                {headers[i]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.label}>
              <th scope="row" className={`${cell} font-semibold whitespace-nowrap text-zinc-600 dark:text-zinc-400`}>
                {row.label}
              </th>
              {row.values.map((v, i) => (
                <td key={plans[i].id} className={`${cell} ${plans[i].id === shownId ? shownCell : ""}`}>
                  {v}
                </td>
              ))}
            </tr>
          ))}
          <tr>
            <th scope="row" className="px-2 py-1.5">
              <span className="sr-only">地図</span>
            </th>
            {plans.map((p) => (
              <td key={p.id} className={`px-2 py-1.5 ${p.id === shownId ? shownCell : ""}`}>
                {p.id === shownId ? (
                  <span className="text-zinc-500">地図に表示中</span>
                ) : (
                  <button type="button" onClick={() => onShow(p.id)} className="narrow:min-h-11 font-medium text-blue-700 underline dark:text-blue-300">
                    地図に出す
                  </button>
                )}
              </td>
            ))}
          </tr>
        </tbody>
      </table>
    </div>
  );
}

// 旅行一覧: 保存した旅行。押すと、その旅行の決定したプラン（なければ最初のプラン）を、プランカードと地図に出す
export function TripList({
  trips,
  plans,
  shownTripId,
  onOpen,
}: {
  trips: Trip[];
  plans: Plan[];
  shownTripId: string | null;
  onOpen: (tripId: string) => void;
}) {
  return (
    <ul className="space-y-1.5">
      {trips.map((t) => {
        const count = plans.filter((p) => p.tripId === t.id).length;
        const main = mainPlanOf(t.id, plans);
        const decided = main?.status === "decided" ? main : null;
        return (
          <li key={t.id}>
            <button
              type="button"
              onClick={() => onOpen(t.id)}
              aria-current={t.id === shownTripId}
              className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left hover:bg-zinc-50 dark:hover:bg-zinc-900 ${
                t.id === shownTripId ? "border-2 border-zinc-900 dark:border-zinc-100" : "border border-zinc-300 dark:border-zinc-700"
              }`}
            >
              <span>
                <span className="block font-semibold">{t.name}</span>
                <span className="block text-xs text-zinc-600 dark:text-zinc-400">
                  {t.when ?? "日付なし"} ・ プラン {count} つ
                  {decided && ` ・ 決定: ${decided.name}（${formatLength(decided.days.length)}）`}
                </span>
              </span>
              <TripStatusBadge status={t.status} />
            </button>
          </li>
        );
      })}
    </ul>
  );
}

// AI の返答に付いてきた部品を、会話欄に出す（交通案カード・比較表・旅行一覧）。
// 比較表と旅行一覧は id だけを持ち、中身は PlansProvider の最新の旅行とプランから引く（あとで直したら、表も変わる）
// onPick は、カードを選んだときに AI に送る言葉を受け取る。もう選べないカード（前の返答のもの）では渡さない
export function ChatWidgetView({ widget, onPick }: { widget: ChatWidget; onPick?: (text: string) => void }) {
  const { trips, plans, shownTrip, shownPlan, showPlan, showTrip } = usePlans();
  switch (widget.kind) {
    case "transport_options":
      return (
        <div className="space-y-1.5">
          {widget.options.map((o, i) => {
            const mark = String.fromCharCode(65 + i);
            return (
              <TransportOptionCard
                key={o.id}
                option={o}
                mark={mark}
                chosen={false}
                onPick={onPick && (() => onPick(pickTransportText(o, mark)))}
              />
            );
          })}
        </div>
      );
    case "comparison": {
      const list = widget.planIds.flatMap((id) => plans.filter((p) => p.id === id));
      if (list.length === 0) return null;
      return <PlanComparisonTable trips={trips} plans={list} shownId={shownPlan?.id ?? null} onShow={showPlan} />;
    }
    case "trip_list": {
      const list = widget.tripIds.flatMap((id) => trips.filter((t) => t.id === id));
      if (list.length === 0) return <p className="text-xs text-zinc-500">保存した旅行はまだありません</p>;
      return <TripList trips={list} plans={plans} shownTripId={shownTrip?.id ?? null} onOpen={showTrip} />;
    }
    case "lodging_options":
      return (
        <div className="space-y-1.5">
          <p className="text-xs text-zinc-600 dark:text-zinc-400">
            {widget.day} 日目の宿の候補（{widget.area}のまわり）
          </p>
          {widget.options.map((o, i) => (
            <LodgingOptionCard key={o.placeId} option={o} mark={i + 1} onPick={onPick && (() => onPick(pickLodgingText(o, i + 1, widget.day)))} />
          ))}
        </div>
      );
  }
}

// 段階 1 の見本の会話。?plan-sample で開いたときだけ、会話欄の頭に出す。
// AI とつないだ後も、画面の見た目を確かめる用に残している（AI の返答に付く部品は ChatWidgetView）。
export function SampleConversation() {
  const { sample, trips, plans, shownTrip, shownPlan, showPlan, showTrip } = usePlans();
  if (!sample) return null;
  const shownId = shownPlan?.id ?? null;
  const hokuriku = plans.filter((p) => p.tripId === trips[0].id);
  return (
    <>
      <p className="text-xs text-zinc-500">見本の旅行と会話です（手元の確認用。場所・時間・金額は例）</p>
      <MessageBubble role="user" text="金沢と白川郷と高山を 2 泊 3 日で回りたい" />
      <MessageBubble role="assistant" text="「北陸旅行」を作りました。交通手段の案を 3 つ出します。時間と費用は目安です。" />
      <div className="space-y-1.5">
        {SAMPLE_TRANSPORT_OPTIONS.map((o, i) => (
          <TransportOptionCard key={o.id} option={o} mark={String.fromCharCode(65 + i)} chosen={i === 0} />
        ))}
      </div>
      <MessageBubble role="user" text="A でいこう" />
      <MessageBubble role="assistant" text="北陸旅行に「電車＋レンタカー」のプランを作りました。プランカードと地図で見られます。" />
      <MessageBubble role="user" text="車のプランも作って比べて" />
      <MessageBubble role="assistant" text="北陸旅行に「自家用車」のプランも作りました。比べると次のとおりです。" />
      <PlanComparisonTable trips={trips} plans={hokuriku} shownId={shownId} onShow={showPlan} />
      <MessageBubble role="user" text="前に作った旅行を見せて" />
      <MessageBubble role="assistant" text={`保存した旅行は ${trips.length} つあります。押すと、決定したプランを地図に出します。`} />
      <TripList trips={trips} plans={plans} shownTripId={shownTrip?.id ?? null} onOpen={showTrip} />
      <MessageBubble role="user" text="北陸の電車のプランと、九州のプランを比べて" />
      <MessageBubble role="assistant" text="旅行をまたいで比べます。" />
      <PlanComparisonTable trips={trips} plans={[hokuriku[0], ...plans.filter((p) => p.tripId === trips[1].id)]} shownId={shownId} onShow={showPlan} />
    </>
  );
}
