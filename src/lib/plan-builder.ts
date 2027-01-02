// AI が出す「日ごとの予定」の短い形を、保存する形（PlanDay[]）に組み立てる（プラン作りの段階 3）。
//
// AI には緯度経度を書かせない（覚え違いが多く、入力も長くなる）。AI は地名だけを書き、
// サーバーが地名から緯度経度を求める。求め方は resolve に任せる（保存したページの地名・出発地点・地名検索）。
// 経路の線は、段階 4 で経路のサービスにつなぐまで、区間の出発と到着を結ぶ 2 点にしておく。

import { z } from "zod";
import type { LatLng, Leg, PlanDay, Spot } from "./plan";
import { MAX_DAYS } from "./plan-schema";

const name = z.string().trim().min(1).max(100);

// AI が書く形。地名と、移動の区間（交通手段・時間と費用の目安）だけ
export const draftDaysSchema = z
  .array(
    z.object({
      spots: z.array(name).max(20).describe("その日に回る場所の名前（順番どおり）。保存した場所なら、保存したときの地名そのまま"),
      legs: z
        .array(
          z.object({
            from: name.describe("出発する場所の名前。1 日目の最初は出発地点（自宅）の名前"),
            to: name.describe("到着する場所の名前"),
            mode: z.enum(["car", "rental_car", "train", "plane"]).describe("car: 自家用車、rental_car: レンタカー、train: 電車、plane: 飛行機"),
            minutes: z.number().int().min(0).max(2880).describe("移動時間の目安（分）"),
            yen: z.number().int().min(0).max(10_000_000).describe("費用の目安（円、1 人分）"),
          }),
        )
        .max(20)
        .describe("その日の移動の区間（順番どおり）"),
      lodging: name.nullable().describe("その日に泊まる地域の名前（「金沢駅の近く」なら「金沢駅」）。最終日は null"),
    }),
  )
  .min(1)
  .max(MAX_DAYS);

export type DraftDays = z.infer<typeof draftDaysSchema>;

export type Resolve = (name: string) => Promise<LatLng | null>;

export type BuildResult = { ok: true; days: PlanDay[] } | { ok: false; error: string; unresolved: string[] };

// 地名を 1 回ずつだけ探すよう、覚えておく
function cached(resolve: Resolve): Resolve {
  const memo = new Map<string, Promise<LatLng | null>>();
  return (n) => {
    let p = memo.get(n);
    if (!p) {
      p = resolve(n);
      memo.set(n, p);
    }
    return p;
  };
}

export async function buildPlanDays(draft: DraftDays, resolveName: Resolve): Promise<BuildResult> {
  const resolve = cached(resolveName);
  const names = new Set<string>();
  for (const day of draft) {
    day.spots.forEach((s) => names.add(s));
    day.legs.forEach((l) => {
      names.add(l.from);
      names.add(l.to);
    });
    if (day.lodging) names.add(day.lodging);
  }

  const found = new Map<string, LatLng>();
  const unresolved: string[] = [];
  await Promise.all(
    [...names].map(async (n) => {
      const at = await resolve(n);
      if (at) found.set(n, at);
      else unresolved.push(n);
    }),
  );
  if (unresolved.length > 0) {
    unresolved.sort();
    return {
      ok: false,
      unresolved,
      error: `次の場所が見つかりませんでした: ${unresolved.join("、")}。駅や市町村など、見つかりやすい名前に言い換えてください`,
    };
  }

  const spot = (n: string): Spot => ({ name: n, ...found.get(n)! });
  const days: PlanDay[] = draft.map((day) => ({
    spots: day.spots.map(spot),
    legs: day.legs.map((l) => ({
      from: l.from,
      to: l.to,
      mode: l.mode,
      minutes: l.minutes,
      yen: l.yen,
      source: "ai_estimate" as const,
      path: [found.get(l.from)!, found.get(l.to)!].map(({ lat, lng }) => ({ lat, lng })),
    })),
    lodging: day.lodging ? spot(day.lodging) : null,
  }));
  return { ok: true, days };
}

// 回る場所どうしをつなぐ区間が抜けていたら、車の区間で補う（AI は電車の区間だけ書いて、駅から先を省くことがある）。
// 駅から離れた場所へは、電車の経路がないので車で行くものとして、道路に沿って描く。時間と費用は距離からの目安
export function addMissingLegs(day: PlanDay): PlanDay {
  const connected = (a: string, b: string) => day.legs.some((l) => l.from === a && l.to === b);
  const touched = (n: string) => day.legs.some((l) => l.from === n || l.to === n);
  const added: Leg[] = [];
  const connect = (a: Spot, b: Spot) => {
    if (a.name === b.name || connected(a.name, b.name) || added.some((l) => l.from === a.name && l.to === b.name)) return;
    const km = distanceKm(a, b);
    added.push({
      from: a.name,
      to: b.name,
      mode: "car",
      minutes: Math.max(5, Math.round((km / 30) * 60)),
      yen: Math.round((km * 20) / 100) * 100,
      source: "ai_estimate",
      path: [a, b].map(({ lat, lng }) => ({ lat, lng })),
    });
  };
  const [first] = day.spots;
  // 着いた場所（駅など）から、その日の最初の場所へ
  if (first && !touched(first.name) && day.legs.length > 0) {
    const last = day.legs[day.legs.length - 1];
    connect({ name: last.to, ...last.path[last.path.length - 1] }, first);
  }
  for (let i = 1; i < day.spots.length; i++) connect(day.spots[i - 1], day.spots[i]);
  return added.length === 0 ? day : { ...day, legs: [...day.legs, ...added] };
}

function distanceKm(a: LatLng, b: LatLng): number {
  const rad = Math.PI / 180;
  const h =
    Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lng - a.lng) * rad) / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(h));
}

// 保存したプランを、AI が書く形に戻す。AI が一部だけを直して保存し直すとき、ほかの日の中身を落とさないように渡す
export function toDraftDays(days: PlanDay[]): DraftDays {
  return days.map((day) => ({
    spots: day.spots.map((s) => s.name),
    legs: day.legs.map(({ from, to, mode, minutes, yen }) => ({ from, to, mode, minutes, yen })),
    lodging: day.lodging?.name ?? null,
  }));
}

// プランを作り直すとき、前に選んだ宿を引き継ぐ。同じ日に、同じ泊まる地域のままなら残す
// （AI は宿を書かないので、引き継がないと作り直すたびに宿が外れてしまう）
export function carryHotels(before: PlanDay[], after: PlanDay[]): PlanDay[] {
  return after.map((day, i) => {
    const hotel = before[i]?.lodging?.hotel;
    if (!day.lodging || !hotel || before[i].lodging?.name !== day.lodging.name) return day;
    return { ...day, lodging: { ...day.lodging, hotel } };
  });
}
