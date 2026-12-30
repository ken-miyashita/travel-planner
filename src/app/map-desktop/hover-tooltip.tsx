"use client";

import { PIN_HEAD_OFFSET, useMarkerPoints } from "./marker-points";

// ホバー中に出すツールチップ（1 つの場所、またはクラスター）
export type TooltipItem = { id: string; lat: number; lng: number; lines: string[] };
export type ClusterHover = (item: TooltipItem | null) => void;

// ピンにマウスを重ねたときの、地名だけのコンパクトなツールチップ
export function HoverTooltip({ items }: { items: TooltipItem[] }) {
  const points = useMarkerPoints(items);
  return (
    <div className="pointer-events-none absolute inset-0 z-20 overflow-hidden">
      {items.map((item) => {
        const point = points[item.id];
        if (!point) return null;
        return (
          <div
            key={item.id}
            role="tooltip"
            className="absolute max-w-64 whitespace-nowrap rounded-lg border border-zinc-300 bg-zinc-200 px-3 py-1.5 text-sm font-bold text-zinc-900 shadow-lg"
            style={{ left: point.x, top: point.y - PIN_HEAD_OFFSET - 14, transform: "translate(-50%, -100%)" }}
          >
            {item.lines.map((line) => (
              <div key={line} className="truncate">
                {line}
              </div>
            ))}
          </div>
        );
      })}
    </div>
  );
}
