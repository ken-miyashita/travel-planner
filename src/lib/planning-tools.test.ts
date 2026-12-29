import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeSupabase } from "./fake-supabase.test-helper";
import { geocode } from "./geocode";
import { getHome, setHome } from "./home";
import type { Plan } from "./plan";
import { PLANNING_TOOL_NAMES, type PlanEvent } from "./plan-events";
import { createPlanningTools } from "./planning-tools";
import { attachLegPaths } from "./route-path";
import { getLodging, searchLodging } from "./lodging-search";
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

vi.mock("./geocode", () => ({ geocode: vi.fn() }));
// 経路のサービス（Routes API・Transitous）は呼ばない。ふだんは区間をそのまま（直線）返す
vi.mock("./route-path", () => ({ attachLegPaths: vi.fn(async (days: unknown) => days) }));
// 宿の検索（Places API）は呼ばない。ID の形の決まりなどは本物を使う
vi.mock("./lodging-search", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./lodging-search")>()),
  searchLodging: vi.fn(),
  getLodging: vi.fn(),
}));
vi.mock("./home", () => ({ getHome: vi.fn(), setHome: vi.fn() }));
vi.mock("./trips", () => ({
  listTrips: vi.fn(),
  getTrip: vi.fn(),
  createTrip: vi.fn(),
  updateTrip: vi.fn(),
  deleteTrip: vi.fn(),
  createPlan: vi.fn(),
  updatePlan: vi.fn(),
  deletePlan: vi.fn(),
  getPlansWithTrips: vi.fn(),
  listAllPlans: vi.fn(),
}));

const TRIP_ID = "11111111-1111-4111-8111-111111111111";
const PLAN_ID = "22222222-2222-4222-8222-222222222222";
const PLAN_ID_2 = "33333333-3333-4333-8333-333333333333";

const trip: StoredTrip = {
  id: TRIP_ID,
  name: "北陸旅行",
  status: "planning",
  origin: { name: "横浜駅", lat: 35.46, lng: 139.62 },
  when: null,
  places: ["兼六園"],
  updatedAt: "2026-12-25T00:00:00Z",
};

const plan = (id: string, name: string, status: Plan["status"] = "draft"): Plan => ({ id, tripId: TRIP_ID, name, status, days: [] });

function setup(savedPages: unknown[] = []) {
  const { client, calls } = fakeSupabase([{ data: savedPages, error: null }]);
  const events: PlanEvent[] = [];
  const tools = createPlanningTools(client as unknown as SupabaseClient, (e) => events.push(e));
  // ツールごとに入力の型が違うので、テストでは名前で選んで呼ぶ
  const run = async (name: string, input: unknown) => {
    const t = tools.find((x) => x.name === name);
    if (!t) throw new Error(`${name} がない`);
    const parsed = t.parse(input);
    return JSON.parse(String(await (t.run as (i: unknown) => Promise<unknown>)(parsed)));
  };
  return { tools, run, events, calls };
}

beforeEach(() => {
  vi.resetAllMocks();
});

describe("createPlanningTools", () => {
  it("ツールの名前は、画面の出し分け（PLANNING_TOOL_NAMES）とそろっている", () => {
    const { tools } = setup();
    expect(new Set(tools.map((t) => t.name))).toEqual(PLANNING_TOOL_NAMES);
  });

  it("AI に渡すツールは、この 15 個だけ（いつのまにか増えないように、名前を書いて確かめる）", () => {
    const { tools } = setup();
    // stop_planning は、これから足すツール。足す前も後も通るように除いて比べる（足すときに、正確な一覧を確かめるテストを足す）
    expect(tools.map((t) => t.name).filter((name) => name !== "stop_planning").sort()).toEqual([
      "choose_lodging",
      "compare_plans",
      "create_trip",
      "delete_plan",
      "delete_trip",
      "find_lodging",
      "list_trips",
      "propose_transport_options",
      "save_plan",
      "set_home",
      "set_plan_status",
      "show_plan",
      "show_trip",
      "start_planning",
      "update_trip",
    ]);
  });

  it("start_planning: 保存した旅行の一覧を返し、自宅がなければ尋ねるよう返す", async () => {
    vi.mocked(getHome).mockResolvedValue(null);
    vi.mocked(listTrips).mockResolvedValue([trip]);
    vi.mocked(listAllPlans).mockResolvedValue([plan(PLAN_ID, "電車")]);
    const { run } = setup();

    const out = await run("start_planning", {});

    expect(out.home).toBeNull();
    expect(out.note).toContain("set_home");
    expect(out.trips).toEqual([{ trip_id: TRIP_ID, name: "北陸旅行", status: "計画中", plan_count: 1 }]);
  });

  it("set_home: 設定の自宅を変える", async () => {
    vi.mocked(setHome).mockResolvedValue({ ok: true, home: { name: "横浜駅", lat: 35.46, lng: 139.62 }, foundAs: "横浜駅" });
    const { run } = setup();
    expect(await run("set_home", { name: "横浜駅" })).toEqual({ ok: true, home: "横浜駅", found_as: "横浜駅" });
    expect(setHome).toHaveBeenCalledWith("横浜駅");
  });

  it("create_trip: 「今回は〇〇から」は旅行の出発地点に渡し、自宅は変えない", async () => {
    vi.mocked(createTrip).mockResolvedValue({ ok: true, value: { ...trip, origin: { name: "大阪駅", lat: 34.7, lng: 135.5 } } });
    const { run, events } = setup();

    const out = await run("create_trip", { name: "北陸旅行", places: ["兼六園"], origin_name: "大阪駅" });

    expect(createTrip).toHaveBeenCalledWith({ name: "北陸旅行", when: null, places: ["兼六園"], originName: "大阪駅" });
    expect(setHome).not.toHaveBeenCalled();
    expect(out.origin).toBe("大阪駅");
    expect(events[0]).toMatchObject({ type: "trips", plans: [] });
  });

  it("delete_trip: confirmed でなければ消さない", async () => {
    const { run, events } = setup();
    const out = await run("delete_trip", { trip_id: TRIP_ID, confirmed: false });
    expect(out.ok).toBe(false);
    expect(deleteTrip).not.toHaveBeenCalled();
    expect(events).toEqual([]);
  });

  it("delete_trip: confirmed なら消して、画面から外す", async () => {
    vi.mocked(deleteTrip).mockResolvedValue({ ok: true, value: null });
    const { run, events } = setup();
    expect(await run("delete_trip", { trip_id: TRIP_ID, confirmed: true })).toEqual({ ok: true });
    expect(events).toEqual([{ type: "trip_removed", tripId: TRIP_ID }]);
  });

  it("delete_plan: confirmed でなければ消さない。confirmed なら消す", async () => {
    vi.mocked(deletePlan).mockResolvedValue({ ok: true, value: null });
    const { run, events } = setup();
    expect((await run("delete_plan", { plan_id: PLAN_ID, confirmed: false })).ok).toBe(false);
    expect(deletePlan).not.toHaveBeenCalled();
    await run("delete_plan", { plan_id: PLAN_ID, confirmed: true });
    expect(deletePlan).toHaveBeenCalledWith(PLAN_ID);
    expect(events).toEqual([{ type: "plan_removed", planId: PLAN_ID }]);
  });

  it("propose_transport_options: 交通案カードを会話欄に送る。値は AI の見積もりと記録する", async () => {
    const { run, events } = setup();
    const out = await run("propose_transport_options", {
      options: [
        { label: "電車", modes: ["train"], minutes: 300, yen: 30000 },
        { label: "自家用車", modes: ["car"], minutes: 420, yen: 25000 },
      ],
    });
    expect(out.shown).toEqual(["A: 電車", "B: 自家用車"]);
    expect(events).toEqual([
      {
        type: "widget",
        widget: {
          kind: "transport_options",
          options: [
            { id: "a", label: "電車", modes: ["train"], minutes: 300, yen: 30000, source: "ai_estimate" },
            { id: "b", label: "自家用車", modes: ["car"], minutes: 420, yen: 25000, source: "ai_estimate" },
          ],
        },
      },
    ]);
  });

  it("propose_transport_options: 案が 1 つだけなら受け付けない", () => {
    const { tools } = setup();
    const t = tools.find((x) => x.name === "propose_transport_options")!;
    expect(() => t.parse({ options: [{ label: "電車", modes: ["train"], minutes: 1, yen: 1 }] })).toThrow();
  });

  const days = [
    {
      spots: ["兼六園"],
      legs: [{ from: "横浜駅", to: "兼六園", mode: "train", minutes: 180, yen: 15000 }],
      lodging: "金沢駅",
    },
    {
      spots: [],
      legs: [{ from: "金沢駅", to: "横浜駅", mode: "train", minutes: 180, yen: 15000 }],
      lodging: null,
    },
  ];

  it("save_plan: 地名を 出発地点 → 保存したページ → 地名検索 の順で探して保存し、プランカードと地図に出す", async () => {
    vi.mocked(getTrip).mockResolvedValueOnce({ trip, plans: [] });
    vi.mocked(geocode).mockImplementation(async (name) => (name === "金沢駅" ? { lat: 36.578, lng: 136.648 } : null));
    const saved = plan(PLAN_ID, "電車");
    vi.mocked(createPlan).mockImplementation(async (_tripId, input) => ({ ok: true, value: { ...saved, days: input.days as Plan["days"] } }));
    vi.mocked(getTrip).mockResolvedValueOnce({ trip, plans: [saved] });
    const { run, events, calls } = setup([
      { title: "兼六園", lat: 36.562, lng: 136.662 },
      { title: "座標なし", lat: null, lng: null },
    ]);

    const out = await run("save_plan", { trip_id: TRIP_ID, name: "電車", days });

    expect(out.ok).toBe(true);
    expect(out.plan_id).toBe(PLAN_ID);
    expect(calls.map((c) => c.table)).toEqual(["saved_pages"]);
    // 出発地点と保存したページで見つかった地名は、地名検索に回さない
    expect(vi.mocked(geocode).mock.calls.map((c) => c[0])).toEqual(["金沢駅"]);
    const savedDays = vi.mocked(createPlan).mock.calls[0][1].days as Plan["days"];
    expect(savedDays[0].spots).toEqual([{ name: "兼六園", lat: 36.562, lng: 136.662 }]);
    expect(savedDays[0].legs[0].path).toEqual([
      { lat: 35.46, lng: 139.62 },
      { lat: 36.562, lng: 136.662 },
    ]);
    expect(savedDays[0].lodging).toMatchObject({ name: "金沢駅", lat: 36.578, lng: 136.648 });
    expect(events).toEqual([
      { type: "trips", trips: [trip], plans: [saved] },
      { type: "show_plan", planId: PLAN_ID },
    ]);
  });

  it("save_plan: 見つからない地名があれば保存せず、言い換えるよう返す", async () => {
    vi.mocked(getTrip).mockResolvedValue({ trip, plans: [] });
    vi.mocked(geocode).mockResolvedValue(null);
    const { run, events } = setup([]);

    const out = await run("save_plan", { trip_id: TRIP_ID, name: "電車", days });

    expect(out.ok).toBe(false);
    expect(out.error).toContain("金沢駅");
    expect(createPlan).not.toHaveBeenCalled();
    expect(events).toEqual([]);
  });

  it("save_plan: plan_id があれば、そのプランを作り直す", async () => {
    vi.mocked(getTrip).mockResolvedValue({ trip, plans: [plan(PLAN_ID, "電車")] });
    vi.mocked(geocode).mockResolvedValue({ lat: 36.5, lng: 136.6 });
    vi.mocked(updatePlan).mockResolvedValue({ ok: true, value: plan(PLAN_ID, "電車（直し）") });
    const { run } = setup([]);

    await run("save_plan", { trip_id: TRIP_ID, plan_id: PLAN_ID, name: "電車（直し）", days });

    expect(createPlan).not.toHaveBeenCalled();
    expect(vi.mocked(updatePlan).mock.calls[0][0]).toBe(PLAN_ID);
  });

  it("compare_plans: プランを読み、比較表を会話欄に送る", async () => {
    const plans = [plan(PLAN_ID, "電車"), plan(PLAN_ID_2, "自家用車")];
    vi.mocked(getPlansWithTrips).mockResolvedValue({ trips: [trip], plans });
    const { run, events } = setup();

    const out = await run("compare_plans", { plan_ids: [PLAN_ID, PLAN_ID_2] });

    expect(out.ok).toBe(true);
    expect(events).toEqual([
      { type: "trips", trips: [trip], plans },
      { type: "widget", widget: { kind: "comparison", planIds: [PLAN_ID, PLAN_ID_2] } },
    ]);
  });

  it("list_trips: 旅行一覧を会話欄に送る", async () => {
    vi.mocked(listTrips).mockResolvedValue([trip]);
    vi.mocked(listAllPlans).mockResolvedValue([plan(PLAN_ID, "電車", "decided")]);
    const { run, events } = setup();

    const out = await run("list_trips", {});

    expect(out.trips[0].plans[0]).toMatchObject({ plan_id: PLAN_ID, status: "決定" });
    expect(events[1]).toEqual({ type: "widget", widget: { kind: "trip_list", tripIds: [TRIP_ID] } });
  });

  it("set_plan_status: 決定にしたら、その旅行を読み直してプランを出す", async () => {
    vi.mocked(updatePlan).mockResolvedValue({ ok: true, value: plan(PLAN_ID, "電車", "decided") });
    vi.mocked(getTrip).mockResolvedValue({ trip, plans: [plan(PLAN_ID, "電車", "decided")] });
    const { run, events } = setup();

    await run("set_plan_status", { plan_id: PLAN_ID, status: "decided" });

    expect(updatePlan).toHaveBeenCalledWith(PLAN_ID, { status: "decided" });
    expect(events.map((e) => e.type)).toEqual(["trips", "show_plan"]);
  });
});

describe("save_plan（経路の線）", () => {
  const days = [
    {
      spots: ["兼六園"],
      legs: [{ from: "横浜駅", to: "兼六園", mode: "train", minutes: 180, yen: 15000 }],
      lodging: "金沢駅",
    },
  ];

  it("地名から場所を求めたあと、経路のサービスで線を求めて、その線で保存する", async () => {
    vi.mocked(getTrip).mockResolvedValue({ trip, plans: [] });
    vi.mocked(geocode).mockResolvedValue({ lat: 36.578, lng: 136.648 });
    vi.mocked(attachLegPaths).mockImplementationOnce(async (built) =>
      built.map((d) => ({
        ...d,
        legs: d.legs.map((l) => ({ ...l, path: [l.path[0], { lat: 36, lng: 138 }, l.path[1]], pathSource: "transitous" as const })),
      })),
    );
    vi.mocked(createPlan).mockResolvedValue({ ok: true, value: plan(PLAN_ID, "電車") });
    const { run } = setup([{ title: "兼六園", lat: 36.562, lng: 136.662 }]);

    const out = await run("save_plan", { trip_id: TRIP_ID, name: "電車", days });

    expect(out.ok).toBe(true);
    // 線を求める前に、場所（両端の緯度経度）は決まっている
    const built = vi.mocked(attachLegPaths).mock.calls[0][0];
    expect(built[0].legs[0].path).toEqual([
      { lat: 35.46, lng: 139.62 },
      { lat: 36.562, lng: 136.662 },
    ]);
    const savedDays = vi.mocked(createPlan).mock.calls[0][1].days as Plan["days"];
    expect(savedDays[0].legs[0]).toMatchObject({
      pathSource: "transitous",
      path: [
        { lat: 35.46, lng: 139.62 },
        { lat: 36, lng: 138 },
        { lat: 36.562, lng: 136.662 },
      ],
    });
  });

  it("見つからない地名があれば、線を求めずに止める", async () => {
    vi.mocked(getTrip).mockResolvedValue({ trip, plans: [] });
    vi.mocked(geocode).mockResolvedValue(null);
    const { run } = setup([]);

    const out = await run("save_plan", { trip_id: TRIP_ID, name: "電車", days });

    expect(out.ok).toBe(false);
    expect(attachLegPaths).not.toHaveBeenCalled();
  });
});

describe("宿の候補（find_lodging・choose_lodging）", () => {
  const area = { name: "金沢駅", lat: 36.578, lng: 136.648 };
  const withNights = (): Plan => ({
    ...plan(PLAN_ID, "電車"),
    days: [
      { spots: [], legs: [], lodging: area },
      { spots: [], legs: [], lodging: null },
    ],
  });
  const option = (placeId: string, name: string) => ({
    placeId,
    name,
    rating: 4.2,
    ratingCount: 321,
    lat: 36.57,
    lng: 136.65,
    url: `https://maps.google.com/?cid=${placeId}`,
  });

  it("find_lodging: その日の泊まる地域のまわりを探し、プランを地図に出して、宿の候補カードを送る", async () => {
    const p = withNights();
    vi.mocked(getPlansWithTrips).mockResolvedValue({ trips: [trip], plans: [p] });
    const options = [option("A1", "金沢ホテル"), option("A2", "旅館かなざわ")];
    vi.mocked(searchLodging).mockResolvedValue({ ok: true, options });
    const { run, events } = setup();

    const out = await run("find_lodging", { plan_id: PLAN_ID, day: 1, wish: "温泉旅館" });

    expect(vi.mocked(searchLodging).mock.calls[0]).toEqual([area, "温泉旅館"]);
    expect(out).toEqual({
      ok: true,
      area: "金沢駅",
      candidates: [
        { number: 1, place_id: "A1", name: "金沢ホテル", rating: "★4.2（321 件）" },
        { number: 2, place_id: "A2", name: "旅館かなざわ", rating: "★4.2（321 件）" },
      ],
    });
    expect(events).toEqual([
      { type: "trips", trips: [trip], plans: [p] },
      { type: "show_plan", planId: PLAN_ID },
      { type: "widget", widget: { kind: "lodging_options", planId: PLAN_ID, day: 1, area: "金沢駅", options } },
    ]);
  });

  it("find_lodging: 泊まらない日・ないプランなら探さない", async () => {
    vi.mocked(getPlansWithTrips).mockResolvedValue({ trips: [trip], plans: [withNights()] });
    const { run, events } = setup();

    expect((await run("find_lodging", { plan_id: PLAN_ID, day: 2 })).ok).toBe(false);
    expect((await run("find_lodging", { plan_id: PLAN_ID, day: 5 })).ok).toBe(false);
    vi.mocked(getPlansWithTrips).mockResolvedValue({ trips: [], plans: [] });
    expect((await run("find_lodging", { plan_id: PLAN_ID, day: 1 })).ok).toBe(false);
    expect(searchLodging).not.toHaveBeenCalled();
    expect(events).toEqual([]);
  });

  it("find_lodging: 見つからなければ、そのことを AI に返し、画面には何も出さない", async () => {
    vi.mocked(getPlansWithTrips).mockResolvedValue({ trips: [trip], plans: [withNights()] });
    vi.mocked(searchLodging).mockResolvedValue({ ok: false, error: "金沢駅のまわりに、条件に合う宿が見つかりませんでした" });
    const { run, events } = setup();

    expect(await run("find_lodging", { plan_id: PLAN_ID, day: 1 })).toEqual({ ok: false, error: expect.stringContaining("金沢駅") });
    expect(events).toEqual([]);
  });

  it("choose_lodging: 宿を ID から読み直して、その日の宿としてプランに残す（泊まる地域は変えない）", async () => {
    const p = withNights();
    vi.mocked(getPlansWithTrips).mockResolvedValue({ trips: [trip], plans: [p] });
    vi.mocked(getLodging).mockResolvedValue(option("A2", "旅館かなざわ"));
    vi.mocked(updatePlan).mockResolvedValue({ ok: true, value: p });
    vi.mocked(getTrip).mockResolvedValue({ trip, plans: [p] });
    const { run, events } = setup();

    const out = await run("choose_lodging", { plan_id: PLAN_ID, day: 1, place_id: "A2" });

    expect(out).toEqual({ ok: true, day: 1, area: "金沢駅", hotel: "旅館かなざわ" });
    expect(getLodging).toHaveBeenCalledWith("A2");
    const [planId, patch] = vi.mocked(updatePlan).mock.calls[0];
    expect(planId).toBe(PLAN_ID);
    expect((patch.days as Plan["days"])[0].lodging).toEqual({
      ...area,
      hotel: { name: "旅館かなざわ", url: "https://maps.google.com/?cid=A2", placeId: "A2", lat: 36.57, lng: 136.65 },
    });
    expect((patch.days as Plan["days"])[1]).toEqual(p.days[1]);
    expect(events).toEqual([
      { type: "trips", trips: [trip], plans: [p] },
      { type: "show_plan", planId: PLAN_ID },
    ]);
  });

  it("choose_lodging: place_id が null なら宿を外し、泊まる地域だけに戻す", async () => {
    const p = withNights();
    p.days[0].lodging = { ...area, hotel: { name: "旅館かなざわ", url: "https://maps.google.com/?cid=A2", placeId: "A2", lat: 36.57, lng: 136.65 } };
    vi.mocked(getPlansWithTrips).mockResolvedValue({ trips: [trip], plans: [p] });
    vi.mocked(updatePlan).mockResolvedValue({ ok: true, value: p });
    vi.mocked(getTrip).mockResolvedValue({ trip, plans: [p] });
    const { run } = setup();

    const out = await run("choose_lodging", { plan_id: PLAN_ID, day: 1, place_id: null });

    expect(out).toEqual({ ok: true, day: 1, area: "金沢駅", hotel: null });
    expect(getLodging).not.toHaveBeenCalled();
    expect((vi.mocked(updatePlan).mock.calls[0][1].days as Plan["days"])[0].lodging).toEqual(area);
  });

  it("choose_lodging: 宿を読めない・泊まらない日なら保存しない", async () => {
    vi.mocked(getPlansWithTrips).mockResolvedValue({ trips: [trip], plans: [withNights()] });
    vi.mocked(getLodging).mockResolvedValue(null);
    const { run } = setup();

    expect((await run("choose_lodging", { plan_id: PLAN_ID, day: 1, place_id: "A2" })).ok).toBe(false);
    expect((await run("choose_lodging", { plan_id: PLAN_ID, day: 2, place_id: "A2" })).ok).toBe(false);
    expect(updatePlan).not.toHaveBeenCalled();
  });

  it("choose_lodging: 形の正しくない place_id は受け付けない", () => {
    const { tools } = setup();
    const t = tools.find((x) => x.name === "choose_lodging")!;
    expect(() => t.parse({ plan_id: PLAN_ID, day: 1, place_id: "../places:searchText" })).toThrow();
  });

  it("save_plan: 作り直すとき、同じ日に同じ泊まる地域なら、前に選んだ宿を引き継ぐ", async () => {
    const hotel = { name: "旅館かなざわ", url: "https://maps.google.com/?cid=A2", placeId: "A2", lat: 36.57, lng: 136.65 };
    const before: Plan = { ...plan(PLAN_ID, "電車"), days: [{ spots: [], legs: [], lodging: { ...area, hotel } }] };
    vi.mocked(getTrip).mockResolvedValue({ trip, plans: [before] });
    vi.mocked(geocode).mockResolvedValue({ lat: 36.578, lng: 136.648 });
    vi.mocked(updatePlan).mockResolvedValue({ ok: true, value: before });
    const { run } = setup([]);

    await run("save_plan", {
      trip_id: TRIP_ID,
      plan_id: PLAN_ID,
      name: "電車",
      days: [{ spots: [], legs: [{ from: "横浜駅", to: "金沢駅", mode: "train", minutes: 180, yen: 15000 }], lodging: "金沢駅" }],
    });

    expect((vi.mocked(updatePlan).mock.calls[0][1].days as Plan["days"])[0].lodging?.hotel).toEqual(hotel);
  });
});

describe("開いている旅行を変えるツール", () => {
  it("stop_planning を含めて、ツールは 16 個だけ", () => {
    const { tools } = setup();
    expect(tools).toHaveLength(16);
    expect(tools.map((t) => t.name)).toContain("stop_planning");
  });

  it("start_planning: 下書きを開く出来事だけを送る", async () => {
    vi.mocked(getHome).mockResolvedValue({ name: "横浜駅", lat: 35.46, lng: 139.62 });
    vi.mocked(listTrips).mockResolvedValue([]);
    vi.mocked(listAllPlans).mockResolvedValue([]);
    const { run, events } = setup();
    await run("start_planning", {});
    expect(events).toEqual([{ type: "start_draft" }]);
  });

  it("stop_planning: 閉じるだけで、何も消さない", async () => {
    const { run, events } = setup();
    expect((await run("stop_planning", {})).ok).toBe(true);
    expect(events).toEqual([{ type: "close_trip" }]);
    expect(deleteTrip).not.toHaveBeenCalled();
    expect(deletePlan).not.toHaveBeenCalled();
  });

  it("create_trip: 作った旅行を開く", async () => {
    vi.mocked(createTrip).mockResolvedValue({ ok: true, value: trip });
    const { run, events } = setup();
    await run("create_trip", { name: "北陸旅行" });
    expect(events).toEqual([
      { type: "trips", trips: [trip], plans: [] },
      { type: "open_trip", tripId: TRIP_ID },
    ]);
  });

  it("show_trip: プランがまだない旅行も開く", async () => {
    vi.mocked(getTrip).mockResolvedValue({ trip, plans: [] });
    const { run, events } = setup();
    await run("show_trip", { trip_id: TRIP_ID });
    expect(events.at(-1)).toEqual({ type: "open_trip", tripId: TRIP_ID });
  });

  it("update_trip: 直した中身を送るだけで、開いている旅行や出しているプランは変えない", async () => {
    vi.mocked(updateTrip).mockResolvedValue({ ok: true, value: trip });
    vi.mocked(getTrip).mockResolvedValue({ trip, plans: [plan(PLAN_ID, "電車")] });
    const { run, events } = setup();
    await run("update_trip", { trip_id: TRIP_ID, status: "visited" });
    expect(events.map((e) => e.type)).toEqual(["trips"]);
  });
});
