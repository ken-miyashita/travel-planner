import { beforeEach, describe, expect, it, vi } from "vitest";
import { requireUser } from "./auth";
import { fakeSupabase } from "./fake-supabase.test-helper";
import { findSpot } from "./find-spot";
import { getHome } from "./home";
import { SAMPLE_PLANS } from "./plan-sample";
import { createPlan, createTrip, deletePlan, deleteTrip, getPlansWithTrips, getTrip, listAllPlans, listTrips, updatePlan, updateTrip } from "./trips";

vi.mock("./auth", () => ({ requireUser: vi.fn() }));
vi.mock("./find-spot", () => ({ findSpot: vi.fn() }));
vi.mock("./home", () => ({ getHome: vi.fn() }));

const HOME = { name: "横浜駅", lat: 35.4, lng: 139.6 };

const tripRow = {
  id: "t1",
  name: "北陸旅行",
  status: "planning",
  origin_name: "横浜駅",
  origin_lat: 35.4,
  origin_lng: 139.6,
  when_text: "11 月の連休",
  places: ["兼六園"],
  updated_at: "2026-12-25T00:00:00Z",
};

const days = SAMPLE_PLANS[0].days;
const planRow = { id: "p1", trip_id: "t1", name: "電車＋レンタカー", status: "draft", days };

function useDb(responses: Parameters<typeof fakeSupabase>[0]) {
  const db = fakeSupabase(responses);
  vi.mocked(requireUser).mockResolvedValue({ supabase: db.client, user: { id: "user-1" } } as never);
  return db;
}

beforeEach(() => {
  vi.mocked(getHome).mockResolvedValue(HOME);
  vi.mocked(findSpot).mockResolvedValue({ lat: 34.7, lng: 135.5, label: "大阪駅" });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("listTrips", () => {
  it("旅行を、データベースの形から画面の形に直して返す", async () => {
    useDb([{ data: [tripRow], error: null }]);
    expect(await listTrips()).toEqual([
      {
        id: "t1",
        name: "北陸旅行",
        status: "planning",
        origin: { name: "横浜駅", lat: 35.4, lng: 139.6 },
        when: "11 月の連休",
        places: ["兼六園"],
        updatedAt: "2026-12-25T00:00:00Z",
      },
    ]);
  });
});

describe("getTrip", () => {
  it("旅行とプランをまとめて返す", async () => {
    useDb([
      { data: tripRow, error: null },
      { data: [planRow], error: null },
    ]);
    const result = await getTrip("t1");
    expect(result?.trip.name).toBe("北陸旅行");
    expect(result?.plans).toEqual([{ id: "p1", tripId: "t1", name: "電車＋レンタカー", status: "draft", days }]);
  });

  it("旅行がなければ null", async () => {
    useDb([{ data: null, error: null }]);
    expect(await getTrip("none")).toBeNull();
  });

  it("日ごとの予定の形が合わないプランは、予定を空にして返す", async () => {
    useDb([
      { data: tripRow, error: null },
      { data: [{ ...planRow, days: [{ broken: true }] }], error: null },
    ]);
    expect((await getTrip("t1"))?.plans[0].days).toEqual([]);
  });
});

describe("createTrip", () => {
  it("出発地点を指定しなければ、自宅から出発する", async () => {
    const db = useDb([{ data: tripRow, error: null }]);
    const result = await createTrip({ name: " 北陸旅行 ", when: "11 月の連休", places: ["兼六園", "兼六園", " "] });
    expect(result.ok).toBe(true);
    expect(findSpot).not.toHaveBeenCalled();
    expect(db.argOf(db.calls[0], "insert")?.[0]).toEqual({
      user_id: "user-1",
      name: "北陸旅行",
      origin_name: "横浜駅",
      origin_lat: 35.4,
      origin_lng: 139.6,
      when_text: "11 月の連休",
      places: ["兼六園"],
    });
  });

  it("「今回は〇〇から」は、その場所を探して出発地点にする（自宅は変えない）", async () => {
    const db = useDb([{ data: tripRow, error: null }]);
    await createTrip({ name: "関西旅行", originName: "大阪駅" });
    expect(findSpot).toHaveBeenCalledWith("大阪駅");
    expect(getHome).not.toHaveBeenCalled();
    expect(db.argOf(db.calls[0], "insert")?.[0]).toEqual(expect.objectContaining({ origin_name: "大阪駅", origin_lat: 34.7 }));
  });

  it("自宅がなく、出発地点も指定がなければ断る", async () => {
    vi.mocked(getHome).mockResolvedValue(null);
    const db = useDb([]);
    const result = await createTrip({ name: "北陸旅行" });
    expect(result).toEqual({ ok: false, error: expect.stringContaining("自宅が登録されていません") });
    expect(db.calls).toHaveLength(0);
  });

  it("名前が空なら、データベースを使わずに断る", async () => {
    const db = useDb([]);
    expect((await createTrip({ name: " " })).ok).toBe(false);
    expect(db.calls).toHaveLength(0);
  });

  it("回りたい場所が多すぎれば断る", async () => {
    useDb([]);
    const places = Array.from({ length: 51 }, (_, i) => `場所${i}`);
    expect((await createTrip({ name: "北陸旅行", places })).ok).toBe(false);
  });
});

describe("updateTrip", () => {
  it("指定した項目だけを書き換える", async () => {
    const db = useDb([{ data: { ...tripRow, status: "visited" }, error: null }]);
    const result = await updateTrip("t1", { status: "visited" });
    expect(result.ok && result.value.status).toBe("visited");
    const row = db.argOf(db.calls[0], "update")?.[0] as Record<string, unknown>;
    expect(Object.keys(row).sort()).toEqual(["status", "updated_at"]);
  });

  it("見つからなければ知らせる", async () => {
    useDb([{ data: null, error: null }]);
    expect(await updateTrip("none", { name: "x" })).toEqual({ ok: false, error: "その旅行は見つかりませんでした" });
  });

  it("おかしな状態は断る", async () => {
    useDb([]);
    expect((await updateTrip("t1", { status: "done" as never })).ok).toBe(false);
  });
});

describe("deleteTrip", () => {
  it("消せたら ok", async () => {
    useDb([{ data: [{ id: "t1" }], error: null }]);
    expect(await deleteTrip("t1")).toEqual({ ok: true, value: null });
  });

  it("見つからなければ知らせる", async () => {
    useDb([{ data: [], error: null }]);
    expect((await deleteTrip("none")).ok).toBe(false);
  });
});

describe("createPlan", () => {
  it("日ごとの予定を確かめてから保存し、旅行の更新日時を新しくする", async () => {
    const db = useDb([
      { data: planRow, error: null },
      { data: null, error: null },
    ]);
    const result = await createPlan("t1", { name: "電車＋レンタカー", days });
    expect(result.ok).toBe(true);
    expect(db.argOf(db.calls[0], "insert")?.[0]).toEqual({ user_id: "user-1", trip_id: "t1", name: "電車＋レンタカー", days });
    expect(db.calls[1].table).toBe("trips");
    expect(db.argOf(db.calls[1], "eq")).toEqual(["id", "t1"]);
  });

  it("日ごとの予定の形が合わなければ、データベースを使わずに断る", async () => {
    const db = useDb([]);
    const result = await createPlan("t1", { name: "電車", days: [{ legs: "x" }] });
    expect(result).toEqual({ ok: false, error: "日ごとの予定の形が正しくありません" });
    expect(db.calls).toHaveLength(0);
  });

  it("予定を渡さなければ、空の予定で作る", async () => {
    const db = useDb([
      { data: { ...planRow, days: [] }, error: null },
      { data: null, error: null },
    ]);
    await createPlan("t1", { name: "電車" });
    expect(db.argOf(db.calls[0], "insert")?.[0]).toEqual(expect.objectContaining({ days: [] }));
  });
});

describe("updatePlan", () => {
  it("決定にするときは、同じ旅行のほかの決定したプランを検討中に戻してから決定にする", async () => {
    const db = useDb([
      { data: { trip_id: "t1" }, error: null }, // どの旅行のプランか
      { data: null, error: null }, // ほかを検討中に戻す
      { data: { ...planRow, status: "decided" }, error: null }, // このプランを決定に
      { data: null, error: null }, // 旅行の更新日時
    ]);
    const result = await updatePlan("p1", { status: "decided" });
    expect(result.ok && result.value.status).toBe("decided");

    const reset = db.calls[1];
    expect(db.argOf(reset, "update")?.[0]).toEqual(expect.objectContaining({ status: "draft" }));
    expect(reset.ops.filter(([op]) => op === "eq").map(([, args]) => args)).toEqual([
      ["trip_id", "t1"],
      ["status", "decided"],
    ]);
    expect(db.argOf(reset, "neq")).toEqual(["id", "p1"]);
    expect(db.argOf(db.calls[2], "update")?.[0]).toEqual(expect.objectContaining({ status: "decided" }));
  });

  it("決定にしないときは、ほかのプランに触らない", async () => {
    const db = useDb([
      { data: { trip_id: "t1" }, error: null },
      { data: planRow, error: null },
      { data: null, error: null },
    ]);
    await updatePlan("p1", { name: "電車だけ" });
    expect(db.calls.map((c) => c.table)).toEqual(["plans", "plans", "trips"]);
  });

  it("プランが見つからなければ知らせる", async () => {
    useDb([{ data: null, error: null }]);
    expect(await updatePlan("none", { name: "x" })).toEqual({ ok: false, error: "そのプランは見つかりませんでした" });
  });

  it("日ごとの予定の形が合わなければ、データベースを使わずに断る", async () => {
    const db = useDb([]);
    expect((await updatePlan("p1", { days: "x" })).ok).toBe(false);
    expect(db.calls).toHaveLength(0);
  });
});

describe("deletePlan", () => {
  it("消したら、旅行の更新日時を新しくする", async () => {
    const db = useDb([
      { data: [{ trip_id: "t1" }], error: null },
      { data: null, error: null },
    ]);
    expect(await deletePlan("p1")).toEqual({ ok: true, value: null });
    expect(db.calls[1].table).toBe("trips");
  });

  it("見つからなければ知らせる", async () => {
    useDb([{ data: [], error: null }]);
    expect((await deletePlan("none")).ok).toBe(false);
  });
});

describe("getPlansWithTrips", () => {
  it("頼まれた順にプランを並べ、その旅行も一緒に返す", async () => {
    const db = useDb([
      { data: [{ ...planRow, id: "p2", name: "自家用車" }, planRow], error: null },
      { data: [tripRow], error: null },
    ]);
    const result = await getPlansWithTrips(["p1", "p2"]);
    expect(result.plans.map((p) => p.id)).toEqual(["p1", "p2"]);
    expect(result.trips.map((t) => t.id)).toEqual(["t1"]);
    expect(db.argOf(db.calls[1], "in")).toEqual(["id", ["t1"]]);
  });

  it("何も頼まれなければ、データベースを使わない", async () => {
    const db = useDb([]);
    expect(await getPlansWithTrips([])).toEqual({ trips: [], plans: [] });
    expect(db.calls).toHaveLength(0);
  });
});

describe("listAllPlans", () => {
  it("本人のプランを、作った順に返す", async () => {
    const db = useDb([{ data: [planRow], error: null }]);
    expect((await listAllPlans()).map((p) => p.id)).toEqual(["p1"]);
    expect(db.argOf(db.calls[0], "order")).toEqual(["created_at", { ascending: true }]);
  });
});
