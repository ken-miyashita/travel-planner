// 自宅（docs/plan-develop-interactive-planning.md の「自宅は、設定画面にも会話にも登録できる」）。
// 最寄り駅か市区町村くらいの粒度で持つ。緯度経度は、登録のときに名前から厳しめに探して求める（find-spot.ts）。
// 設定画面（/settings）からも、段階 3 では AI のツールからも使う。

import { requireUser } from "./auth";
import { findSpot } from "./find-spot";
import type { Spot } from "./plan";

export const MAX_HOME_NAME = 100;

// foundAs: Google が返した場所の名前。思った場所かを、人が画面で確かめられるようにする
export type HomeResult = { ok: true; home: Spot; foundAs: string } | { ok: false; error: string };

export async function getHome(): Promise<Spot | null> {
  const { supabase } = await requireUser();
  const { data, error } = await supabase
    .from("user_settings")
    .select("home_name, home_lat, home_lng")
    .maybeSingle();
  if (error) throw new Error(`自宅を読めませんでした: ${error.message}`);
  if (!data || data.home_name == null || data.home_lat == null || data.home_lng == null) return null;
  return { name: data.home_name, lat: data.home_lat, lng: data.home_lng };
}

export async function setHome(input: string): Promise<HomeResult> {
  const name = input.trim();
  if (!name) return { ok: false, error: "自宅（最寄り駅か市区町村）を入れてください" };
  if (name.length > MAX_HOME_NAME) return { ok: false, error: `自宅は ${MAX_HOME_NAME} 文字までにしてください` };

  const { supabase, user } = await requireUser();
  const found = await findSpot(name);
  if (!found) return { ok: false, error: `「${name}」の場所が見つかりませんでした。駅や市区町村の名前で入れてください` };

  const home = { name, lat: found.lat, lng: found.lng };
  const { error } = await supabase.from("user_settings").upsert({
    user_id: user.id,
    home_name: home.name,
    home_lat: home.lat,
    home_lng: home.lng,
    updated_at: new Date().toISOString(),
  });
  if (error) return { ok: false, error: `自宅を保存できませんでした: ${error.message}` };
  return { ok: true, home, foundAs: found.label };
}
