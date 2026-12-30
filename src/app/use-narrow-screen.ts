"use client";

import { useSyncExternalStore } from "react";
import { NARROW_QUERY } from "@/lib/narrow-screen";

function subscribe(onChange: () => void) {
  const query = window.matchMedia(NARROW_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

// 狭い画面（スマホの配置を使う画面）か。サーバーでは分からないので null。
// 配置を選ぶところ（saved-pages-map.tsx）だけで使う。中身の部品では使わず、大きさの違いは CSS の narrow: で付ける
export function useNarrowScreen(): boolean | null {
  return useSyncExternalStore<boolean | null>(subscribe, () => window.matchMedia(NARROW_QUERY).matches, () => null);
}
