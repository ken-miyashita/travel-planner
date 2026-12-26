// プランの日ごとの予定（plans.days、jsonb）の形を確かめる。
// 段階 3 では AI が書くので、データベースに入れる前と、読み出したあとの両方で確かめる
// （docs/plan-develop-interactive-planning.md）。

import { z } from "zod";
import type { PlanDay } from "./plan";

export const MAX_DAYS = 14;
const MAX_LEGS_PER_DAY = 20;
const MAX_SPOTS_PER_DAY = 20;
const MAX_POINTS_PER_LEG = 2000; // 経路のサービスの点も入るので多めにとる
const MAX_NAME = 100;

const name = z.string().trim().min(1).max(MAX_NAME);
const latLng = { lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) };
const point = z.object(latLng);
const spot = z.object({ name, ...latLng });

const httpUrl = z
  .string()
  .max(2000)
  .refine((v) => {
    try {
      const u = new URL(v);
      return u.protocol === "https:" || u.protocol === "http:";
    } catch {
      return false;
    }
  }, "http か https の URL");

const leg = z.object({
  from: name,
  to: name,
  mode: z.enum(["car", "rental_car", "train", "plane"]),
  minutes: z.number().int().min(0).max(60 * 48),
  yen: z.number().int().min(0).max(10_000_000),
  source: z.enum(["ai_estimate", "routes_api", "transit_service"]),
  path: z.array(point).min(2).max(MAX_POINTS_PER_LEG),
  pathSource: z.enum(["routes_api", "transitous", "straight"]).optional(),
});

const hotel = z
  .object({
    name,
    url: httpUrl,
    placeId: z.string().regex(/^[A-Za-z0-9_-]{1,300}$/).optional(),
    lat: latLng.lat.optional(),
    lng: latLng.lng.optional(),
  })
  .refine((h) => (h.lat == null) === (h.lng == null), "緯度と経度はそろえて入れる");
const lodging = spot.extend({ hotel: hotel.optional() });

const day = z.object({
  spots: z.array(spot).max(MAX_SPOTS_PER_DAY),
  legs: z.array(leg).max(MAX_LEGS_PER_DAY),
  lodging: lodging.nullable(),
});

export const planDaysSchema = z.array(day).max(MAX_DAYS);

// 形が合えば PlanDay[]、合わなければ null
export function parsePlanDays(value: unknown): PlanDay[] | null {
  const result = planDaysSchema.safeParse(value);
  return result.success ? result.data : null;
}
