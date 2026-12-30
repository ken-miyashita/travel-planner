"use client";

import { useMap } from "@vis.gl/react-google-maps";
import { useEffect, useRef } from "react";
import { pointOnScreen } from "@/lib/map-camera";
import type { MapPage } from "@/lib/map-page";
import { showsTabs, type SheetSize, type SheetTab } from "@/lib/map-sheet";
import { PlaceInfo } from "../place-content";
import {
  DraftInfo,
  PlanDetail,
  PlanDetailToggle,
  PlanStatusButton,
  PlanSummary,
  PlanTitle,
  PlanTotals,
  UnplannedTripInfo,
} from "../plan-content";
import { usePlans } from "../plans";
import { AiSheet, CloseAiSheetButton, MicOnMark } from "./ai-sheet";
import { BottomSheet } from "./bottom-sheet";
import { useKeyboard } from "./use-keyboard";
import type { MapSheetState } from "./use-map-sheet";

const TAB_LABEL: Record<SheetTab, string> = { plan: "プラン", places: "場所", ai: "AI" };

// 地図のシート（docs/ui-components.md）: 下のシートに、プラン・選んだ場所の説明・AI との会話のどれかを出す。<APIProvider> の中に置く
export function MapSheet({ sheet, onClosePlace }: { sheet: MapSheetState; onClosePlace: (id: string) => void }) {
  const { shownPlan } = usePlans();
  const keyboard = useKeyboard();
  useKeepPinInView(sheet);
  if (sheet.tab === null) return null;
  const typing = sheet.tab === "ai" ? keyboard : null;
  return (
    <BottomSheet
      label={`${TAB_LABEL[sheet.tab]}のシート`}
      size={sheet.size}
      heights={sheet.heights}
      dragHeight={sheet.dragHeight}
      onSize={sheet.setSize}
      onDrag={sheet.setDragHeight}
      onContentHeight={sheet.setContentHeight}
      scrollKey={sheet.tab === "plan" ? `plan:${shownPlan?.id ?? ""}` : sheet.tab === "ai" ? "ai" : `places:${sheet.pressed?.count ?? 0}`}
      fill={sheet.tab === "ai"}
      keyboard={typing}
      tabs={showsTabs(sheet.tabs) && <SheetTabs tabs={sheet.tabs} current={sheet.tab} placeCount={sheet.places.length} onSelect={sheet.selectTab} />}
    >
      {sheet.tab === "plan" ? (
        <PlanSheet size={sheet.size} onSize={sheet.setSize} />
      ) : sheet.tab === "ai" ? (
        <AiSheet compact={typing?.compact ?? false} />
      ) : (
        <PlaceSheet places={sheet.places} onClose={onClosePlace} />
      )}
    </BottomSheet>
  );
}

// シートのタブ。高さは map-sheet.ts の TABS_HEIGHT（45px）とそろえる
function SheetTabs({
  tabs,
  current,
  placeCount,
  onSelect,
}: {
  tabs: SheetTab[];
  current: SheetTab;
  placeCount: number;
  onSelect: (tab: SheetTab) => void;
}) {
  return (
    <div className="flex h-[45px] flex-none border-b border-zinc-300 px-4 dark:border-zinc-700">
      {tabs.map((tab) => (
        <button
          key={tab}
          type="button"
          aria-pressed={tab === current}
          onClick={() => onSelect(tab)}
          className={`flex-1 border-b-[3px] text-[15px] ${
            tab === current ? "border-current font-bold" : "border-transparent font-medium text-zinc-600 dark:text-zinc-400"
          }`}
        >
          {TAB_LABEL[tab]}
          {tab === "places" && ` (${placeCount})`}
          {tab === "ai" && <MicOnMark />}
        </button>
      ))}
      {current === "ai" && <CloseAiSheetButton />}
    </div>
  );
}

// プランのシート: 「大」では、日ごとの要約の代わりにプラン詳細を出す
function PlanSheet({ size, onSize }: { size: SheetSize; onSize: (size: SheetSize) => void }) {
  const { shownTrip: trip, shownPlan: plan } = usePlans();
  if (!trip) return <DraftInfo />;
  if (!plan) return <UnplannedTripInfo trip={trip} />;
  const open = size === "large";
  return (
    <>
      <PlanTitle trip={trip} plan={plan} />
      <div className="mt-2">{open ? <PlanDetail plan={plan} /> : <PlanSummary trip={trip} plan={plan} />}</div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-2 border-t border-zinc-200 pt-1 text-xs text-zinc-600 dark:border-zinc-800 dark:text-zinc-400">
        <PlanTotals plan={plan} />
        <PlanDetailToggle open={open} onToggle={() => onSize(open ? "medium" : "large")} />
        <PlanStatusButton key={plan.id} plan={plan} />
      </div>
    </>
  );
}

// 場所のシート: 選んだ場所の説明を、新しく選んだ順に縦に並べる。色は、パソコンのポップアップと同じ（暗い画面でも明るい地）
function PlaceSheet({ places, onClose }: { places: MapPage[]; onClose: (id: string) => void }) {
  return (
    <ul className="flex flex-col gap-2 pt-2">
      {places.map((page) => (
        <li key={page.id} className="rounded-lg bg-zinc-200 px-3 pt-3 pb-1 text-zinc-900">
          <PlaceInfo page={page} onClose={() => onClose(page.id)} />
        </li>
      ))}
    </ul>
  );
}

// 画面の端から、ピンをこれだけ離す（上は、メニューと AI チャットボタンの分も空ける）
const PIN_MARGIN = { top: 110, bottom: 24, x: 24 };

// ピンを押すとシートが出て地図が低くなる。押したピンが見えなくなるときは、見える所まで地図を動かす
function useKeepPinInView({ pressed, places }: MapSheetState) {
  const map = useMap();
  const handled = useRef(0);
  useEffect(() => {
    if (!map || !pressed || handled.current === pressed.count) return;
    const page = places.find((p) => p.id === pressed.id);
    const center = map.getCenter();
    const zoom = map.getZoom();
    if (!page || !center || zoom === undefined) return;
    handled.current = pressed.count;
    const div = map.getDiv();
    const viewport = { width: div.clientWidth, height: div.clientHeight };
    const at = pointOnScreen(page, center.toJSON(), zoom, viewport);
    const visible =
      at.x >= PIN_MARGIN.x &&
      at.x <= viewport.width - PIN_MARGIN.x &&
      at.y >= Math.min(PIN_MARGIN.top, viewport.height / 2) &&
      at.y <= viewport.height - PIN_MARGIN.bottom;
    if (!visible) map.panTo({ lat: page.lat, lng: page.lng });
  }, [map, pressed, places]);
}
