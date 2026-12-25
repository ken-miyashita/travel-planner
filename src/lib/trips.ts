// 旅行とプランの読み書き（docs/plan-develop-interactive-planning.md の段階 2）。
// 段階 3 で AI のツールから呼ぶ。読み書きの前に requireUser() を呼び、ログイン中の本人として
// Supabase を使う。行レベルセキュリティで、本人の旅行とプランだけに絞られる。
// SQL を AI に書かせず、ここに決まった形の読み書きだけを用意する。

import { requireUser } from "./auth";
import { findSpot } from "./find-spot";
import { getHome } from "./home";
import type { Plan, PlanDay, PlanStatus, Spot, Trip, TripStatus } from "./plan";
import { parsePlanDays } from "./plan-schema";

export const MAX_NAME = 100;
export const MAX_PLACES = 50;

// データベースに保存した旅行。回りたい場所（保存したページの地名）も持つ
export type StoredTrip = Trip & { places: string[]; updatedAt: string };

export type Result<T> = { ok: true; value: T } | { ok: false; error: string };

type TripRow = {
  id: string;
  name: string;
  status: TripStatus;
  origin_name: string;
  origin_lat: number;
  origin_lng: number;
  when_text: string | null;
  places: string[];
  updated_at: string;
};

type PlanRow = { id: string; trip_id: string; name: string; status: PlanStatus; days: unknown };

const TRIP_COLUMNS = "id, name, status, origin_name, origin_lat, origin_lng, when_text, places, updated_at";
const PLAN_COLUMNS = "id, trip_id, name, status, days";

function toTrip(row: TripRow): StoredTrip {
  return {
    id: row.id,
    name: row.name,
    status: row.status,
    origin: { name: row.origin_name, lat: row.origin_lat, lng: row.origin_lng },
    when: row.when_text,
    places: row.places,
    updatedAt: row.updated_at,
  };
}

function toPlan(row: PlanRow): Plan {
  const days = parsePlanDays(row.days);
  // 形の合わないデータは画面に出さない（AI が書く前に確かめているので、ふつうは起きない）
  if (!days) console.error(`プランの日ごとの予定の形が合いません: ${row.id}`);
  return { id: row.id, tripId: row.trip_id, name: row.name, status: row.status, days: days ?? [] };
}

function checkName(input: string, what: string): Result<string> {
  const name = input.trim();
  if (!name) return { ok: false, error: `${what}を入れてください` };
  if (name.length > MAX_NAME) return { ok: false, error: `${what}は ${MAX_NAME} 文字までにしてください` };
  return { ok: true, value: name };
}

function checkPlaces(places: string[]): Result<string[]> {
  const list = [...new Set(places.map((p) => p.trim()).filter(Boolean))];
  if (list.length > MAX_PLACES) return { ok: false, error: `回りたい場所は ${MAX_PLACES} か所までにしてください` };
  if (list.some((p) => p.length > MAX_NAME)) return { ok: false, error: `地名は ${MAX_NAME} 文字までにしてください` };
  return { ok: true, value: list };
}

function checkWhen(when: string | null): Result<string | null> {
  const value = when?.trim() || null;
  if (value && value.length > MAX_NAME) return { ok: false, error: `日付や時期は ${MAX_NAME} 文字までにしてください` };
  return { ok: true, value };
}

// 出発地点を決める。名前を指定されたらその場所（「今回は大阪駅から」）、なければ自宅
async function resolveOrigin(originName: string | undefined): Promise<Result<Spot>> {
  if (originName !== undefined) {
    const name = checkName(originName, "出発地点");
    if (!name.ok) return name;
    const found = await findSpot(name.value);
    if (!found) return { ok: false, error: `「${name.value}」の場所が見つかりませんでした` };
    return { ok: true, value: { name: name.value, lat: found.lat, lng: found.lng } };
  }
  const home = await getHome();
  if (!home) return { ok: false, error: "自宅が登録されていません。先に自宅（最寄り駅か市区町村）を登録してください" };
  return { ok: true, value: home };
}

const now = () => new Date().toISOString();

// ---- 旅行 ----

export async function listTrips(): Promise<StoredTrip[]> {
  const { supabase } = await requireUser();
  const { data, error } = await supabase.from("trips").select(TRIP_COLUMNS).order("updated_at", { ascending: false });
  if (error) throw new Error(`旅行の一覧を読めませんでした: ${error.message}`);
  return (data as TripRow[]).map(toTrip);
}

// 旅行と、そのプランをまとめて読む。なければ null
export async function getTrip(id: string): Promise<{ trip: StoredTrip; plans: Plan[] } | null> {
  const { supabase } = await requireUser();
  const { data, error } = await supabase.from("trips").select(TRIP_COLUMNS).eq("id", id).maybeSingle();
  if (error) throw new Error(`旅行を読めませんでした: ${error.message}`);
  if (!data) return null;
  const plans = await supabase.from("plans").select(PLAN_COLUMNS).eq("trip_id", id).order("created_at", { ascending: true });
  if (plans.error) throw new Error(`プランを読めませんでした: ${plans.error.message}`);
  return { trip: toTrip(data as TripRow), plans: (plans.data as PlanRow[]).map(toPlan) };
}

export async function createTrip(input: {
  name: string;
  when?: string | null;
  places?: string[];
  originName?: string; // 自宅以外から出発するときだけ
}): Promise<Result<StoredTrip>> {
  const name = checkName(input.name, "旅行の名前");
  if (!name.ok) return name;
  const when = checkWhen(input.when ?? null);
  if (!when.ok) return when;
  const places = checkPlaces(input.places ?? []);
  if (!places.ok) return places;

  const { supabase, user } = await requireUser();
  const origin = await resolveOrigin(input.originName);
  if (!origin.ok) return origin;

  const { data, error } = await supabase
    .from("trips")
    .insert({
      user_id: user.id,
      name: name.value,
      origin_name: origin.value.name,
      origin_lat: origin.value.lat,
      origin_lng: origin.value.lng,
      when_text: when.value,
      places: places.value,
    })
    .select(TRIP_COLUMNS)
    .single();
  if (error) return { ok: false, error: `旅行を作れませんでした: ${error.message}` };
  return { ok: true, value: toTrip(data as TripRow) };
}

export async function updateTrip(
  id: string,
  patch: { name?: string; status?: TripStatus; when?: string | null; places?: string[]; originName?: string },
): Promise<Result<StoredTrip>> {
  const row: Record<string, unknown> = { updated_at: now() };
  if (patch.name !== undefined) {
    const name = checkName(patch.name, "旅行の名前");
    if (!name.ok) return name;
    row.name = name.value;
  }
  if (patch.status !== undefined) {
    if (patch.status !== "planning" && patch.status !== "visited") return { ok: false, error: "旅行の状態が正しくありません" };
    row.status = patch.status;
  }
  if (patch.when !== undefined) {
    const when = checkWhen(patch.when);
    if (!when.ok) return when;
    row.when_text = when.value;
  }
  if (patch.places !== undefined) {
    const places = checkPlaces(patch.places);
    if (!places.ok) return places;
    row.places = places.value;
  }

  const { supabase } = await requireUser();
  if (patch.originName !== undefined) {
    const origin = await resolveOrigin(patch.originName);
    if (!origin.ok) return origin;
    row.origin_name = origin.value.name;
    row.origin_lat = origin.value.lat;
    row.origin_lng = origin.value.lng;
  }

  const { data, error } = await supabase.from("trips").update(row).eq("id", id).select(TRIP_COLUMNS).maybeSingle();
  if (error) return { ok: false, error: `旅行を直せませんでした: ${error.message}` };
  if (!data) return { ok: false, error: "その旅行は見つかりませんでした" };
  return { ok: true, value: toTrip(data as TripRow) };
}

// 旅行を消す。プランも一緒に消える（on delete cascade）。消す前に人に確かめるのは、呼ぶ側の役目
export async function deleteTrip(id: string): Promise<Result<null>> {
  const { supabase } = await requireUser();
  const { data, error } = await supabase.from("trips").delete().eq("id", id).select("id");
  if (error) return { ok: false, error: `旅行を消せませんでした: ${error.message}` };
  if (!data || data.length === 0) return { ok: false, error: "その旅行は見つかりませんでした" };
  return { ok: true, value: null };
}

// ---- プラン ----

export async function createPlan(tripId: string, input: { name: string; days?: unknown }): Promise<Result<Plan>> {
  const name = checkName(input.name, "プランの名前");
  if (!name.ok) return name;
  const days = parsePlanDays(input.days ?? []);
  if (!days) return { ok: false, error: "日ごとの予定の形が正しくありません" };

  const { supabase, user } = await requireUser();
  const { data, error } = await supabase
    .from("plans")
    .insert({ user_id: user.id, trip_id: tripId, name: name.value, days })
    .select(PLAN_COLUMNS)
    .single();
  // 他人の旅行や、ない旅行の id なら、行レベルセキュリティか外部キーで弾かれる
  if (error) return { ok: false, error: `プランを作れませんでした: ${error.message}` };
  await touchTrip(supabase, tripId);
  return { ok: true, value: toPlan(data as PlanRow) };
}

// プランを直す。「決定」にするときは、同じ旅行のほかの決定したプランを「検討中」に戻す
export async function updatePlan(
  id: string,
  patch: { name?: string; status?: PlanStatus; days?: unknown },
): Promise<Result<Plan>> {
  const row: Record<string, unknown> = { updated_at: now() };
  if (patch.name !== undefined) {
    const name = checkName(patch.name, "プランの名前");
    if (!name.ok) return name;
    row.name = name.value;
  }
  if (patch.days !== undefined) {
    const days = parsePlanDays(patch.days);
    if (!days) return { ok: false, error: "日ごとの予定の形が正しくありません" };
    row.days = days satisfies PlanDay[];
  }
  if (patch.status !== undefined) {
    if (patch.status !== "draft" && patch.status !== "decided") return { ok: false, error: "プランの状態が正しくありません" };
    row.status = patch.status;
  }

  const { supabase } = await requireUser();
  const current = await supabase.from("plans").select("trip_id").eq("id", id).maybeSingle();
  if (current.error) return { ok: false, error: `プランを読めませんでした: ${current.error.message}` };
  if (!current.data) return { ok: false, error: "そのプランは見つかりませんでした" };
  const tripId = (current.data as { trip_id: string }).trip_id;

  if (patch.status === "decided") {
    const reset = await supabase
      .from("plans")
      .update({ status: "draft", updated_at: now() })
      .eq("trip_id", tripId)
      .eq("status", "decided")
      .neq("id", id);
    if (reset.error) return { ok: false, error: `ほかのプランを検討中に戻せませんでした: ${reset.error.message}` };
  }

  const { data, error } = await supabase.from("plans").update(row).eq("id", id).select(PLAN_COLUMNS).maybeSingle();
  if (error) return { ok: false, error: `プランを直せませんでした: ${error.message}` };
  if (!data) return { ok: false, error: "そのプランは見つかりませんでした" };
  await touchTrip(supabase, tripId);
  return { ok: true, value: toPlan(data as PlanRow) };
}

// プランを消す。消す前に人に確かめるのは、呼ぶ側の役目
export async function deletePlan(id: string): Promise<Result<null>> {
  const { supabase } = await requireUser();
  const { data, error } = await supabase.from("plans").delete().eq("id", id).select("trip_id");
  if (error) return { ok: false, error: `プランを消せませんでした: ${error.message}` };
  if (!data || data.length === 0) return { ok: false, error: "そのプランは見つかりませんでした" };
  await touchTrip(supabase, (data[0] as { trip_id: string }).trip_id);
  return { ok: true, value: null };
}

// プランが変わったら、旅行の更新日時も新しくする（旅行一覧で、最近さわった旅行を上に出す）
async function touchTrip(supabase: Awaited<ReturnType<typeof requireUser>>["supabase"], tripId: string) {
  const { error } = await supabase.from("trips").update({ updated_at: now() }).eq("id", tripId);
  if (error) console.error(`旅行の更新日時を変えられませんでした: ${error.message}`);
}

// 指定したプランと、その旅行をまとめて読む（比較表で、旅行をまたいで比べるときにも使う）。
// 見つからない id は飛ばす
export async function getPlansWithTrips(planIds: string[]): Promise<{ trips: StoredTrip[]; plans: Plan[] }> {
  if (planIds.length === 0) return { trips: [], plans: [] };
  const { supabase } = await requireUser();
  const plans = await supabase.from("plans").select(PLAN_COLUMNS).in("id", planIds);
  if (plans.error) throw new Error(`プランを読めませんでした: ${plans.error.message}`);
  const found = (plans.data as PlanRow[]).map(toPlan);
  // 頼まれた順に並べる
  found.sort((a, b) => planIds.indexOf(a.id) - planIds.indexOf(b.id));
  const tripIds = [...new Set(found.map((p) => p.tripId))];
  if (tripIds.length === 0) return { trips: [], plans: [] };
  const trips = await supabase.from("trips").select(TRIP_COLUMNS).in("id", tripIds);
  if (trips.error) throw new Error(`旅行を読めませんでした: ${trips.error.message}`);
  return { trips: (trips.data as TripRow[]).map(toTrip), plans: found };
}

// 本人のすべてのプランを読む（旅行一覧で、旅行ごとのプランの数と決定したプランを出すため）
export async function listAllPlans(): Promise<Plan[]> {
  const { supabase } = await requireUser();
  const { data, error } = await supabase.from("plans").select(PLAN_COLUMNS).order("created_at", { ascending: true });
  if (error) throw new Error(`プランを読めませんでした: ${error.message}`);
  return (data as PlanRow[]).map(toPlan);
}
