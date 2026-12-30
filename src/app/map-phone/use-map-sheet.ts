"use client";

import { useCallback, useMemo, useState, useSyncExternalStore } from "react";
import type { MapPage } from "@/lib/map-page";
import {
  aiSheetHeights,
  availableTabs,
  mapBottomInset,
  openTab,
  settleTabs,
  sheetHeights,
  showsTabs,
  touchTab,
  type SheetHeights,
  type SheetSize,
  type SheetTab,
} from "@/lib/map-sheet";
import { useChatOpen } from "../chat";
import { usePlans } from "../plans";
import { useSelectedPlaces } from "../selected-places";

export type MapSheetState = {
  tabs: SheetTab[]; // 出すタブ。空なら、シートを出さない
  tab: SheetTab | null; // 見ているタブ
  places: MapPage[]; // 選んだ場所。新しく選んだ順
  pressed: { id: string; count: number } | null; // 最後に押して選んだピン（count は押した回数）
  size: SheetSize;
  heights: SheetHeights;
  dragHeight: number | null; // つまみを動かしている間の高さ
  mapInset: number; // 地図の下端を上げる高さ
  selectTab: (tab: SheetTab) => void;
  setSize: (size: SheetSize) => void;
  setDragHeight: (height: number | null) => void;
  setContentHeight: (height: number) => void;
  pressPin: (id: string) => void; // 地図のピンを押した
};

function subscribeResize(onChange: () => void) {
  window.addEventListener("resize", onChange);
  return () => window.removeEventListener("resize", onChange);
}

// 下のシートの状態。シートの高さで地図の下端も変わるので、両方の親（saved-pages-map.tsx）が呼ぶ。
// 決まりは src/lib/map-sheet.ts にある
export function useMapSheet(selected: MapPage[]): MapSheetState {
  const aiOpen = useChatOpen();
  const { openTrip, shownTrip, uiChanges, newTripCount } = usePlans();
  const { selectedIds, toggle } = useSelectedPlaces();
  const viewportHeight = useSyncExternalStore(subscribeResize, () => window.innerHeight, () => 0);
  const [recent, setRecent] = useState<SheetTab[]>([]);
  const [size, setSize] = useState<SheetSize>("medium");
  const [dragHeight, setDragHeight] = useState<number | null>(null);
  const [contentHeight, setContentHeight] = useState<number | null>(null);
  const [pressed, setPressed] = useState<MapSheetState["pressed"]>(null);

  const hasTrip = openTrip.kind === "draft" || shownTrip !== null;
  const tabs = availableTabs(hasTrip, selected.length, aiOpen);

  // 画面の操作で旅行を開いたら、プランに切り替える（AI と話している途中なら、そのまま）。AI が開いたときは uiChanges が変わらないので、見ているタブのまま
  const [seenUiChanges, setSeenUiChanges] = useState(uiChanges);
  let next = recent;
  if (seenUiChanges !== uiChanges) {
    setSeenUiChanges(uiChanges);
    if (hasTrip && next[0] !== "ai") {
      next = openTab(next, "plan");
      setSize("medium");
    }
  }
  // AI シートを開いたら AI に切り替え、閉じたら残ったタブを「中」で見せる
  const [seenAiOpen, setSeenAiOpen] = useState(aiOpen);
  if (seenAiOpen !== aiOpen) {
    setSeenAiOpen(aiOpen);
    if (aiOpen) next = touchTab(next, "ai");
    setSize("medium");
  }
  // 「新規の旅行」では AI が話しかけるので、AI シートが開いていれば AI に切り替える（閉じていれば、このあと開く）
  const [seenNewTrip, setSeenNewTrip] = useState(newTripCount);
  if (seenNewTrip !== newTripCount) {
    setSeenNewTrip(newTripCount);
    if (aiOpen) next = touchTab(next, "ai");
  }
  next = settleTabs(next, tabs);
  if (next !== recent) setRecent(next);
  // シートを閉じたら、次は「中」で出す
  if (tabs.length === 0 && size !== "medium") setSize("medium");

  const tab = next[0] ?? null;
  const talking = tab === "ai";
  const pressPin = useCallback(
    (id: string) => {
      // もう一度押して外すときと、AI と話している途中は、タブも大きさも変えない
      if (!selectedIds.includes(id) && !talking) {
        setRecent((prev) => openTab(prev, "places"));
        setSize("medium");
        setPressed((prev) => ({ id, count: (prev?.count ?? 0) + 1 }));
      }
      toggle(id);
    },
    [selectedIds, toggle, talking],
  );
  const selectTab = useCallback((tab: SheetTab) => setRecent((prev) => touchTab(prev, tab)), []);

  const places = useMemo(
    () => [...selected].sort((a, b) => selectedIds.indexOf(b.id) - selectedIds.indexOf(a.id)),
    [selected, selectedIds],
  );
  const heights = talking ? aiSheetHeights(viewportHeight) : sheetHeights(viewportHeight, showsTabs(tabs) ? 2 : 1, contentHeight);
  const shownSize = talking && size === "small" ? "medium" : size; // AI シートに「小」はない
  return {
    tabs,
    tab,
    places,
    pressed,
    size: shownSize,
    heights,
    dragHeight,
    mapInset: tabs.length === 0 ? 0 : Math.min(mapBottomInset(shownSize, heights, dragHeight), Math.round(viewportHeight / 2)), // 地図は、少なくとも半分は残す
    selectTab,
    setSize,
    setDragHeight,
    setContentHeight,
    pressPin,
  };
}
