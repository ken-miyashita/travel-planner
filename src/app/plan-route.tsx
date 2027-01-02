"use client";

import { AdvancedMarker, useMap } from "@vis.gl/react-google-maps";
import { useEffect } from "react";
import { lodgingPosition, planPoints, type Lodging, type LodgingOption, type Spot } from "@/lib/plan";
import { dayColor, legLine, legLineShape, usesTransitous } from "@/lib/plan-route";
import { usePlans } from "./plans";

// 地図の上のプランの表示（docs/ui-components.md）: 経路・出発地点マーク・宿マーク・凡例。
// 地図に出すのは、プランカードに出しているプラン 1 つだけ。

export type FitRoute = (map: google.maps.Map, bounds: google.maps.LatLngBounds) => void;

// 経路: 色は日ごと、線の形は交通手段（車は実線、電車は点線、飛行機は弧）。<Map> の中に置く。
// fitRoute は、経路の全体が見えるように地図を動かす関数。何に隠れるかは配置で違うので、配置の部品が決める（描画のたびに作り直さないこと）
export function PlanRoute({ fitRoute }: { fitRoute: FitRoute }) {
  const map = useMap();
  const { shownTrip, shownPlan, lodgingCandidates } = usePlans();

  useEffect(() => {
    if (!map || !shownPlan || !shownTrip) return;
    const lines: google.maps.Polyline[] = [];
    shownPlan.days.forEach((day, i) => {
      const color = dayColor(i);
      for (const leg of day.legs) {
        const shape = legLineShape(leg);
        const path = legLine(leg.mode, leg.path);
        // 下に白い縁を敷いて、地図の道や線路の上でも線が見えるようにする
        lines.push(new google.maps.Polyline({ map, path, strokeColor: "#ffffff", strokeOpacity: 0.9, strokeWeight: 9, zIndex: 1, clickable: false }));
        lines.push(
          new google.maps.Polyline({
            map,
            path,
            strokeColor: color,
            strokeOpacity: shape === "dashed" ? 0 : 0.95,
            strokeWeight: shape === "arc" ? 4 : 5,
            zIndex: 2,
            clickable: false,
            // 点線は、短い線の記号を一定の間隔で並べて描く
            icons:
              shape === "dashed"
                ? [{ icon: { path: "M 0,-1 0,1", strokeColor: color, strokeOpacity: 1, strokeWeight: 5, scale: 3 }, offset: "0", repeat: "16px" }]
                : undefined,
          }),
        );
      }
    });

    // プランを切り替えたら、経路の全体が見えるように動かす
    const bounds = new google.maps.LatLngBounds();
    for (const p of planPoints(shownTrip, shownPlan)) bounds.extend(p);
    fitRoute(map, bounds);

    return () => lines.forEach((line) => line.setMap(null));
  }, [map, shownTrip, shownPlan, fitRoute]);

  if (!shownPlan || !shownTrip) return null;
  return (
    <>
      <OriginMarker spot={shownTrip.origin} />
      {shownPlan.days.map((day, i) => day.lodging && <LodgingMarker key={i} lodging={day.lodging} night={i + 1} />)}
      {lodgingCandidates?.options.map((o, i) => <LodgingCandidateMarker key={o.placeId} option={o} mark={i + 1} />)}
    </>
  );
}

// 出発地点マーク
function OriginMarker({ spot }: { spot: Spot }) {
  return (
    <AdvancedMarker position={spot} title={`出発: ${spot.name}`} zIndex={3}>
      <div className="flex h-7 w-7 items-center justify-center rounded-full border-2 border-white bg-zinc-900 text-white shadow">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M3 11l9-7 9 7M5 10v10h14V10" />
        </svg>
      </div>
    </AdvancedMarker>
  );
}

// 宿マーク: 泊まる場所。宿を選んでいれば宿の名前、まだなら地域の名前を出す
function LodgingMarker({ lodging, night }: { lodging: Lodging; night: number }) {
  const name = lodging.hotel?.name ?? lodging.name;
  return (
    <AdvancedMarker position={lodgingPosition(lodging)} title={`${night} 泊目: ${name}`} zIndex={3}>
      <div className="flex items-center gap-1 rounded-md border-2 border-zinc-900 bg-white px-1.5 py-0.5 text-xs font-semibold text-zinc-900 shadow">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M3 18V7M3 14h18v4M7 13v-2h6v2" />
        </svg>
        {night} 泊目
      </div>
    </AdvancedMarker>
  );
}

// 宿の候補マーク: 会話欄の宿の候補カードの宿の位置。番号はカードと同じ
function LodgingCandidateMarker({ option, mark }: { option: LodgingOption; mark: number }) {
  return (
    <AdvancedMarker position={{ lat: option.lat, lng: option.lng }} title={`宿の候補 ${mark}: ${option.name}`} zIndex={4}>
      <div className="flex h-6 w-6 items-center justify-center rounded-full border-2 border-white bg-emerald-700 text-xs font-bold text-white shadow">
        {mark}
      </div>
    </AdvancedMarker>
  );
}

// 凡例: 日ごとの色と交通手段ごとの線の形を出す。<Map> の外に置く。位置は配置が className で決める
export function RouteLegend({ className }: { className: string }) {
  const { shownPlan } = usePlans();
  if (!shownPlan) return null;
  return (
    <div
      aria-label="経路の凡例"
      className={`pointer-events-none absolute z-10 space-y-1.5 rounded-lg bg-white/95 px-3 py-2 text-xs text-zinc-900 shadow-md narrow:flex narrow:flex-wrap narrow:items-center narrow:gap-x-2.5 narrow:gap-y-0.5 narrow:space-y-0 narrow:px-2 narrow:py-1 narrow:text-[11px] ${className}`}
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 narrow:contents">
        {shownPlan.days.map((_, i) => (
          <span key={i} className="flex items-center gap-1">
            <span aria-hidden className="inline-block h-1 w-6 rounded" style={{ background: dayColor(i) }} />
            {i + 1} 日目
          </span>
        ))}
      </div>
      <div className="flex items-center gap-3 narrow:contents">
        <span className="flex items-center gap-1">
          <span aria-hidden className="inline-block w-6 border-t-[3px] border-zinc-600" />車
        </span>
        <span className="flex items-center gap-1">
          <span aria-hidden className="inline-block w-6 border-t-[3px] border-dashed border-zinc-600" />電車
        </span>
        <span className="flex items-center gap-1">
          <span aria-hidden className="inline-block h-2 w-6 rounded-t-full border-[2.5px] border-b-0 border-zinc-600" />飛行機
        </span>
      </div>
      {usesTransitous(shownPlan) && (
        // Transitous の利用条件: 出典のページと OpenStreetMap の著作権表示へのリンクを見える所に置く
        <p className="pointer-events-auto text-[10px] text-zinc-500 narrow:basis-full narrow:text-[9px] narrow:leading-tight">
          電車の経路:{" "}
          <a href="https://transitous.org/sources/" target="_blank" rel="noreferrer" className="underline">
            Transitous（データの出典）
          </a>{" "}
          ・{" "}
          <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer" className="underline">
            © OpenStreetMap
          </a>
        </p>
      )}
    </div>
  );
}
