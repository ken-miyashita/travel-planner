import type { SupabaseClient } from "@supabase/supabase-js";
import { betaZodTool } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { geocode } from "./geocode";
import { getHome, setHome } from "./home";
import {
  PLAN_STATUS_LABEL,
  TRIP_STATUS_LABEL,
  comparisonHeaders,
  comparisonRows,
  daySummary,
  formatDuration,
  formatYen,
  mainPlanOf,
  planTotals,
  type LatLng,
  type Plan,
  type TransportOption,
} from "./plan";
import { buildPlanDays, draftDaysSchema } from "./plan-builder";
import type { PlanEvent } from "./plan-events";
import { attachLegPaths } from "./route-path";
import {
  createPlan,
  createTrip,
  deletePlan,
  deleteTrip,
  getPlansWithTrips,
  getTrip,
  listAllPlans,
  listTrips,
  updatePlan,
  updateTrip,
  type StoredTrip,
} from "./trips";

// AI と会話して旅行プランを立てるためのツール（docs/plan-develop-interactive-planning.md の段階 3）。
//
// - AI が書き込めるのは、旅行・プラン・設定の自宅だけ。保存したページは読むだけのまま
// - 書き込みは src/lib/trips.ts と src/lib/home.ts の決まった関数だけを通す（SQL を AI に書かせない）
// - 旅行やプランを消すのは、ユーザーに確かめてから（confirmed: true のときだけ消す）
// - 地名から緯度経度を求めるのはサーバー（plan-builder.ts）。AI には緯度経度を書かせない
// - ツールの結果は AI に返すと同時に、emit で画面にも送る（プランカード・地図・会話欄の部品を変える）

type Emit = (event: PlanEvent) => void;

const id = z.string().uuid();

// ---- AI に返す要約（短く。緯度経度は入れない） ----

function planSummary(trip: StoredTrip, plan: Plan) {
  const totals = planTotals(plan);
  return {
    plan_id: plan.id,
    name: plan.name,
    status: PLAN_STATUS_LABEL[plan.status],
    days: plan.days.map((_, i) => `${i + 1} 日目: ${daySummary(trip, plan, i)}`),
    total: plan.days.length ? `移動 ${formatDuration(totals.minutes)}・${formatYen(totals.yen)}（目安）` : "まだ予定がない",
  };
}

function tripSummary(trip: StoredTrip, plans: Plan[]) {
  return {
    trip_id: trip.id,
    name: trip.name,
    status: TRIP_STATUS_LABEL[trip.status],
    origin: trip.origin.name,
    when: trip.when ?? "未定",
    places: trip.places,
    plans: plans.filter((p) => p.tripId === trip.id).map((p) => planSummary(trip, p)),
  };
}

const fail = (error: string) => JSON.stringify({ ok: false, error });

// 地名から緯度経度を求める。出発地点 → 保存したページの地名 → 地名検索 の順
function createResolver(supabase: SupabaseClient, trip: StoredTrip) {
  let saved: Promise<Map<string, LatLng>> | null = null;
  const loadSaved = () =>
    (saved ??= (async () => {
      const { data, error } = await supabase.from("saved_pages").select("title, lat, lng");
      if (error) throw new Error(`保存したページを読めませんでした: ${error.message}`);
      const map = new Map<string, LatLng>();
      for (const row of data as { title: string; lat: number | null; lng: number | null }[]) {
        if (row.lat != null && row.lng != null && !map.has(row.title)) map.set(row.title, { lat: row.lat, lng: row.lng });
      }
      return map;
    })());
  return async (name: string): Promise<LatLng | null> => {
    if (name === trip.origin.name) return { lat: trip.origin.lat, lng: trip.origin.lng };
    const hit = (await loadSaved()).get(name);
    if (hit) return hit;
    return geocode(name);
  };
}

// 旅行とプランを読み直して、画面に送る
async function sendTrip(emit: Emit, tripId: string, showPlanId?: string) {
  const loaded = await getTrip(tripId);
  if (!loaded) return null;
  emit({ type: "trips", trips: [loaded.trip], plans: loaded.plans });
  const show = showPlanId ?? mainPlanOf(tripId, loaded.plans)?.id;
  if (show) emit({ type: "show_plan", planId: show });
  return loaded;
}

export function createPlanningTools(supabase: SupabaseClient, emit: Emit) {
  return [
    betaZodTool({
      name: "start_planning",
      description:
        "旅行のプラン作りを始める。ユーザーが「ルートを考えたい」「旅行の計画を立てたい」「〇〇に行く予定を組みたい」のように、" +
        "旅行の日程・回り方・交通手段・泊まる所を決めたがったら、最初に 1 回呼ぶ。" +
        "自宅（出発地点）と、保存してある旅行の一覧を返す。自宅が null なら、プランを作る前にユーザーに自宅（最寄り駅か市区町村）を尋ね、set_home で登録する。",
      inputSchema: z.object({}),
      run: async () => {
        emit({ type: "planning" });
        const [home, trips, plans] = await Promise.all([getHome(), listTrips(), listAllPlans()]);
        return JSON.stringify({
          home: home ? home.name : null,
          note: home ? undefined : "自宅が未登録です。ユーザーに最寄り駅か市区町村を尋ねて、set_home で登録してください",
          trips: trips.map((t) => ({ trip_id: t.id, name: t.name, status: TRIP_STATUS_LABEL[t.status], plan_count: plans.filter((p) => p.tripId === t.id).length })),
        });
      },
    }),
    betaZodTool({
      name: "set_home",
      description:
        "ユーザーの自宅（旅行の出発地点）を設定に登録する。ユーザーが自宅の場所を答えたときだけ使う。" +
        "「今回は大阪駅から」のように、その旅行だけ別の場所から出発するときは、これではなく create_trip や update_trip の origin_name を使う。" +
        "住所までは要らないので、最寄り駅か市区町村の名前で登録する。",
      inputSchema: z.object({ name: z.string().min(1).max(100).describe("最寄り駅か市区町村。例: 「横浜駅」「世田谷区」") }),
      run: async ({ name }) => {
        const result = await setHome(name);
        return result.ok ? JSON.stringify({ ok: true, home: result.home.name, found_as: result.foundAs }) : fail(result.error);
      },
    }),
    betaZodTool({
      name: "list_trips",
      description:
        "保存してある旅行の一覧を、会話欄に旅行一覧として出し、各旅行のプランの要約を返す。" +
        "使う場面の例: 「前に作った旅行を見せて」「どんな旅行を計画してたっけ」「九州旅行はどうなってる？」。",
      inputSchema: z.object({}),
      run: async () => {
        const [trips, plans] = await Promise.all([listTrips(), listAllPlans()]);
        emit({ type: "trips", trips, plans });
        emit({ type: "widget", widget: { kind: "trip_list", tripIds: trips.map((t) => t.id) } });
        return JSON.stringify({ trips: trips.map((t) => tripSummary(t, plans)) });
      },
    }),
    betaZodTool({
      name: "show_trip",
      description:
        "1 つの旅行を開いて、決定したプラン（なければ最初のプラン）を左のプランカードと地図に出し、旅行とプランの要約を返す。" +
        "前に作った旅行の続きを相談するときに使う。trip_id は start_planning か list_trips の結果から使う。",
      inputSchema: z.object({ trip_id: id }),
      run: async ({ trip_id }) => {
        const loaded = await sendTrip(emit, trip_id);
        return loaded ? JSON.stringify(tripSummary(loaded.trip, loaded.plans)) : fail("その旅行は見つかりませんでした");
      },
    }),
    betaZodTool({
      name: "create_trip",
      description:
        "新しい旅行を作る（「北陸旅行」のような旅行そのもの。回り方の案はプランとして別に作る）。" +
        "回りたい場所が決まったら呼ぶ。出発地点はふつう自宅なので origin_name は入れない。" +
        "ユーザーが「今回は〇〇から」と言ったときだけ origin_name を入れる（自宅の設定は変わらない）。",
      inputSchema: z.object({
        name: z.string().min(1).max(100).describe("旅行の名前。例: 「北陸旅行」"),
        when: z.string().max(100).nullable().optional().describe("日付や時期。例: 「11 月の連休」。決まっていなければ省く"),
        places: z.array(z.string().min(1).max(100)).max(50).optional().describe("回りたい場所。保存した場所なら、保存したときの地名そのまま"),
        origin_name: z.string().min(1).max(100).optional().describe("自宅以外から出発するときだけ。例: 「大阪駅」"),
      }),
      run: async (input) => {
        const result = await createTrip({ name: input.name, when: input.when ?? null, places: input.places, originName: input.origin_name });
        if (!result.ok) return fail(result.error);
        emit({ type: "trips", trips: [result.value], plans: [] });
        return JSON.stringify({ ok: true, ...tripSummary(result.value, []) });
      },
    }),
    betaZodTool({
      name: "update_trip",
      description:
        "旅行の名前・状態・時期・回りたい場所・出発地点を直す。入れた項目だけを変える。" +
        "status は planning（計画中）か visited（行った）。旅行から帰ったと言われたら visited にする。",
      inputSchema: z.object({
        trip_id: id,
        name: z.string().min(1).max(100).optional(),
        status: z.enum(["planning", "visited"]).optional(),
        when: z.string().max(100).nullable().optional(),
        places: z.array(z.string().min(1).max(100)).max(50).optional(),
        origin_name: z.string().min(1).max(100).optional(),
      }),
      run: async (input) => {
        const result = await updateTrip(input.trip_id, {
          name: input.name,
          status: input.status,
          when: input.when,
          places: input.places,
          originName: input.origin_name,
        });
        if (!result.ok) return fail(result.error);
        const loaded = await sendTrip(emit, input.trip_id);
        return JSON.stringify({ ok: true, ...(loaded ? tripSummary(loaded.trip, loaded.plans) : {}) });
      },
    }),
    betaZodTool({
      name: "delete_trip",
      description:
        "旅行を、そのプランも全部まとめて消す。元に戻せない。" +
        "ユーザーが消してと言っても、まず「〇〇旅行とそのプランを全部消してよいですか」と確かめ、はいと答えたあとで confirmed: true にして呼ぶ。" +
        "確かめる前は呼ばない。",
      inputSchema: z.object({ trip_id: id, confirmed: z.boolean().describe("ユーザーが消してよいと答えたら true") }),
      run: async ({ trip_id, confirmed }) => {
        if (!confirmed) return fail("まだ消していません。ユーザーに確かめてから confirmed: true で呼んでください");
        const result = await deleteTrip(trip_id);
        if (!result.ok) return fail(result.error);
        emit({ type: "trip_removed", tripId: trip_id });
        return JSON.stringify({ ok: true });
      },
    }),
    betaZodTool({
      name: "propose_transport_options",
      description:
        "交通手段の案を 2〜4 個、会話欄に交通案カードとして出す。出発地点と回る場所の距離を考えて、現実的な組み合わせを選ぶ" +
        "（例: 電車だけ、電車＋レンタカー、自宅から自家用車、飛行機＋レンタカー）。" +
        "時間と費用は、出発地点から帰るまでの合計の目安（1 人分）。どれにするかはユーザーに選んでもらう。",
      inputSchema: z.object({
        options: z
          .array(
            z.object({
              label: z.string().min(1).max(40).describe("例: 「電車＋レンタカー」"),
              modes: z.array(z.enum(["car", "rental_car", "train", "plane"])).min(1).max(4),
              minutes: z.number().int().min(0).max(10000).describe("移動時間の合計の目安（分）"),
              yen: z.number().int().min(0).max(10_000_000).describe("費用の合計の目安（円）"),
            }),
          )
          .min(2)
          .max(4),
      }),
      run: async ({ options }) => {
        const list: TransportOption[] = options.map((o, i) => ({ id: String.fromCharCode(97 + i), ...o, source: "ai_estimate" }));
        emit({ type: "widget", widget: { kind: "transport_options", options: list } });
        return JSON.stringify({ ok: true, shown: list.map((o, i) => `${String.fromCharCode(65 + i)}: ${o.label}`) });
      },
    }),
    betaZodTool({
      name: "save_plan",
      description:
        "旅行のプラン（回り方の案）を保存し、左のプランカードと地図に出す。plan_id を入れなければ新しいプランを作り、入れればそのプランを作り直す。" +
        "日ごとに、回る場所・移動の区間（交通手段・時間と費用の目安）・泊まる地域を書く。1 日目の最初の区間は出発地点（旅行の origin）から、最終日の最後は出発地点へ戻る。" +
        "地名だけを書けば、サーバーが場所を探す（緯度経度は書かない）。見つからない地名があると保存されないので、言い換えて呼び直す。" +
        "泊まる地域は、まず地域（駅や温泉地の名前）にする。宿の名前は、ユーザーが求めたときだけ考える。",
      inputSchema: z.object({
        trip_id: id,
        plan_id: id.optional().describe("作り直すときだけ"),
        name: z.string().min(1).max(100).describe("プランの名前。交通手段が分かる名前にする。例: 「電車＋レンタカー」"),
        days: draftDaysSchema,
      }),
      run: async ({ trip_id, plan_id, name, days }) => {
        const loaded = await getTrip(trip_id);
        if (!loaded) return fail("その旅行は見つかりませんでした");
        const built = await buildPlanDays(days, createResolver(supabase, loaded.trip));
        if (!built.ok) return fail(built.error);
        // 経路の線を、交通手段ごとに経路のサービスで求める（求められなければ直線）
        const routed = await attachLegPaths(built.days);
        const result = plan_id
          ? await updatePlan(plan_id, { name, days: routed })
          : await createPlan(trip_id, { name, days: routed });
        if (!result.ok) return fail(result.error);
        await sendTrip(emit, trip_id, result.value.id);
        return JSON.stringify({ ok: true, ...planSummary(loaded.trip, result.value) });
      },
    }),
    betaZodTool({
      name: "set_plan_status",
      description:
        "プランの状態を変える。decided（決定）にすると、同じ旅行のほかの決定したプランは draft（検討中）に戻る。" +
        "ユーザーが「このプランにする」「これで決まり」と言ったら decided にする。",
      inputSchema: z.object({ plan_id: id, status: z.enum(["draft", "decided"]) }),
      run: async ({ plan_id, status }) => {
        const result = await updatePlan(plan_id, { status });
        if (!result.ok) return fail(result.error);
        await sendTrip(emit, result.value.tripId, plan_id);
        return JSON.stringify({ ok: true, plan_id, status: PLAN_STATUS_LABEL[status] });
      },
    }),
    betaZodTool({
      name: "delete_plan",
      description:
        "プランを 1 つ消す。元に戻せない。まず「〇〇のプランを消してよいですか」と確かめ、はいと答えたあとで confirmed: true にして呼ぶ。確かめる前は呼ばない。",
      inputSchema: z.object({ plan_id: id, confirmed: z.boolean().describe("ユーザーが消してよいと答えたら true") }),
      run: async ({ plan_id, confirmed }) => {
        if (!confirmed) return fail("まだ消していません。ユーザーに確かめてから confirmed: true で呼んでください");
        const result = await deletePlan(plan_id);
        if (!result.ok) return fail(result.error);
        emit({ type: "plan_removed", planId: plan_id });
        return JSON.stringify({ ok: true });
      },
    }),
    betaZodTool({
      name: "show_plan",
      description: "プランを左のプランカードと地図に出す。地図に出せるプランは 1 つだけ。「電車のプランを見せて」「車のほうに切り替えて」のときに使う。",
      inputSchema: z.object({ plan_id: id }),
      run: async ({ plan_id }) => {
        const { trips, plans } = await getPlansWithTrips([plan_id]);
        if (plans.length === 0) return fail("そのプランは見つかりませんでした");
        emit({ type: "trips", trips, plans });
        emit({ type: "show_plan", planId: plan_id });
        return JSON.stringify({ ok: true, ...planSummary(trips[0], plans[0]) });
      },
    }),
    betaZodTool({
      name: "compare_plans",
      description:
        "2〜4 個のプランを、会話欄に比較表として並べる（日数・交通手段・移動時間・費用の目安・泊まる地域）。" +
        "ふつうは同じ旅行のプランどうしを比べるが、ユーザーが頼めば、別の旅行のプランとも比べられる。",
      inputSchema: z.object({ plan_ids: z.array(id).min(2).max(4) }),
      run: async ({ plan_ids }) => {
        const { trips, plans } = await getPlansWithTrips(plan_ids);
        if (plans.length < 2) return fail("比べるプランが見つかりませんでした");
        emit({ type: "trips", trips, plans });
        emit({ type: "widget", widget: { kind: "comparison", planIds: plans.map((p) => p.id) } });
        const headers = comparisonHeaders(trips, plans);
        return JSON.stringify({
          ok: true,
          columns: headers,
          rows: comparisonRows(plans).map((r) => ({ item: r.label, values: r.values })),
        });
      },
    }),
  ];
}
