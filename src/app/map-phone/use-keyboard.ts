"use client";

import { useMemo, useSyncExternalStore } from "react";
import { keyboardArea, type KeyboardArea } from "@/lib/map-sheet";

function subscribe(onChange: () => void) {
  const v = window.visualViewport;
  window.addEventListener("resize", onChange);
  v?.addEventListener("resize", onChange);
  v?.addEventListener("scroll", onChange);
  return () => {
    window.removeEventListener("resize", onChange);
    v?.removeEventListener("resize", onChange);
    v?.removeEventListener("scroll", onChange);
  };
}

function read(): KeyboardArea | null {
  const v = window.visualViewport;
  return v ? keyboardArea(window.innerHeight, v) : null;
}

// スマホのキーボードの上の、見えている範囲。出ていなければ null。決まりは src/lib/map-sheet.ts の keyboardArea
export function useKeyboard(): KeyboardArea | null {
  // 値が同じなら描き直さないよう、文字列にして比べる
  const key = useSyncExternalStore(subscribe, () => JSON.stringify(read()), () => "null");
  return useMemo(() => JSON.parse(key) as KeyboardArea | null, [key]);
}
