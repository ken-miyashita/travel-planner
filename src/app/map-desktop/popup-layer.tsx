"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { MapPage } from "@/lib/map-page";
import {
  FADE_MS,
  MOVE_MS,
  RESIZE_SETTLE_MS,
  easeToward,
  withExiting,
  type ExitingItem,
} from "@/lib/popup-animation";
import { POPUP_GAP, clampScroll, layoutPopups, sortByY } from "@/lib/popup-layout";
import { PlaceInfo } from "../place-content";
import { usePlans } from "../plans";
import { PIN_HEAD_OFFSET, useMarkerPoints } from "./marker-points";

// 左の列の位置（左上のメニューボタンの下から、画面の下まで）。上にプランカード、その下にポップアップ列を並べる。
// プランカード（plan-card.tsx）の位置と幅も、これにそろえている
const COLUMN_LEFT = 16;
const COLUMN_TOP = 64;
const COLUMN_BOTTOM = 16;
const COLUMN_WIDTH = 288;

type Anim = { top: number; height: number; opacity: number };

// 目標の値へなめらかに近づけた「いま見せる値」を返す。値が変わるたびに少しずつ動かす（requestAnimationFrame）。
// 新しく現れたものは、目標の位置・大きさで透明から始める（位置はスライドさせない）。
function useAnimated(targets: Record<string, Anim>): Record<string, Anim> {
  const [display, setDisplay] = useState<Record<string, Anim>>({});
  const curRef = useRef<Record<string, Anim>>({});
  const targetsRef = useRef(targets);
  const rafRef = useRef<number | null>(null);
  const lastRef = useRef(0);

  useEffect(() => {
    targetsRef.current = targets;
    if (rafRef.current !== null) return;

    const tick = (now: number) => {
      const dt = lastRef.current ? Math.min(now - lastRef.current, 64) : 16;
      lastRef.current = now;
      const cur = curRef.current;
      const goal = targetsRef.current;
      const next: Record<string, Anim> = {};
      let changed = false;
      for (const id of Object.keys(goal)) {
        const t = goal[id];
        const c = cur[id] ?? { top: t.top, height: t.height, opacity: 0 };
        const n = {
          top: easeToward(c.top, t.top, dt),
          height: easeToward(c.height, t.height, dt),
          opacity: easeToward(c.opacity, t.opacity, dt, 0.01),
        };
        if (!cur[id] || n.top !== c.top || n.height !== c.height || n.opacity !== c.opacity) changed = true;
        next[id] = n;
      }
      if (Object.keys(cur).length !== Object.keys(next).length) changed = true;
      curRef.current = next;
      if (changed) {
        setDisplay(next);
        rafRef.current = requestAnimationFrame(tick);
      } else {
        rafRef.current = null;
        lastRef.current = 0;
      }
    };
    rafRef.current = requestAnimationFrame(tick);
  });

  useEffect(
    () => () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    },
    [],
  );

  // 動きがまだ始まっていないもの（追加の直後）は、目標の位置で透明にしておく
  const result: Record<string, Anim> = {};
  for (const id of Object.keys(targets)) {
    result[id] = display[id] ?? { ...targets[id], opacity: 0 };
  }
  return result;
}

// 左に並べるポップアップ列と、ピンとの間の吹き出し線。
// 増えるとき: まず既存のものが動いて場所をあけ、そこへ新しいものがフェードインする。
// 減るとき: まずフェードアウトし、そのあとで残りが詰める。
// ウインドウの大きさが変わったとき: 大きさが落ち着いてから新しいレイアウトへなめらかに動く。
export function PopupLayer({ selected, onClose }: { selected: MapPage[]; onClose: (id: string) => void }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [layoutHeight, setLayoutHeight] = useState(0);
  const [scroll, setScroll] = useState(0);
  // 消えている途中のもの（フェードアウトが終わるまで場所をあけておく）
  const [exiting, setExiting] = useState<Record<string, ExitingItem<MapPage>>>({});
  // 場所をあけ終わって、見せてよくなったもの
  const [shown, setShown] = useState<string[]>([]);
  const prevRef = useRef<MapPage[]>([]);
  const timers = useRef<{ enter: Record<string, number>; exit: Record<string, number> }>({ enter: {}, exit: {} });

  // 消えている途中のピンにも吹き出し線がつながっているので、位置を追い続ける
  const tracked = useMemo(
    () => [...selected, ...Object.values(exiting).map((e) => e.item).filter((p) => !selected.some((s) => s.id === p.id))],
    [selected, exiting],
  );
  const points = useMarkerPoints(tracked);

  useLayoutEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const measure = () => setSize({ width: el.clientWidth, height: el.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // ウインドウの大きさが変わっている間は動かさず、落ち着いてから新しい高さでレイアウトする（最初だけすぐ）
  useEffect(() => {
    if (size.height === layoutHeight) return;
    const timer = window.setTimeout(() => setLayoutHeight(size.height), layoutHeight === 0 ? 0 : RESIZE_SETTLE_MS);
    return () => window.clearTimeout(timer);
  }, [size.height, layoutHeight]);

  // 地図の上にあるピンのポップアップほど上に並べる。吹き出しがほとんど交差しない
  const ordered = useMemo(() => sortByY(selected, (id) => points[id]?.y), [selected, points]);

  // 増えた・減ったものを見つけて、アニメーションの段取りを進める
  useEffect(() => {
    const t = timers.current;
    const prev = prevRef.current;
    const nowIds = new Set(ordered.map((p) => p.id));
    const prevIds = new Set(prev.map((p) => p.id));
    prevRef.current = ordered;

    const removed = prev.map((item, index) => ({ item, index })).filter(({ item }) => !nowIds.has(item.id));
    const added = ordered.filter((p) => !prevIds.has(p.id));

    for (const { item, index } of removed) {
      window.clearTimeout(t.enter[item.id]);
      delete t.enter[item.id];
      setShown((s) => s.filter((id) => id !== item.id));
      setExiting((e) => ({ ...e, [item.id]: { item, index } }));
      // フェードアウトが終わったら、列から外して残りを詰める
      t.exit[item.id] = window.setTimeout(() => {
        delete t.exit[item.id];
        setExiting((e) => {
          const rest = { ...e };
          delete rest[item.id];
          return rest;
        });
      }, FADE_MS);
    }
    for (const page of added) {
      if (t.exit[page.id] !== undefined) {
        // フェードアウトの途中で選び直された。そのまま戻す
        window.clearTimeout(t.exit[page.id]);
        delete t.exit[page.id];
        setExiting((e) => {
          const rest = { ...e };
          delete rest[page.id];
          return rest;
        });
        setShown((s) => [...s, page.id]);
      } else {
        // まず場所をあけて、動き終わるころにフェードインさせる
        t.enter[page.id] = window.setTimeout(() => {
          delete t.enter[page.id];
          setShown((s) => (s.includes(page.id) ? s : [...s, page.id]));
        }, MOVE_MS);
      }
    }
  }, [ordered]);

  useEffect(() => {
    const t = timers.current;
    return () => {
      Object.values(t.enter).forEach((id) => window.clearTimeout(id));
      Object.values(t.exit).forEach((id) => window.clearTimeout(id));
      t.enter = {};
      t.exit = {};
    };
  }, []);

  const rows = useMemo(() => withExiting(ordered, Object.values(exiting)), [ordered, exiting]);
  // カードごとの、中身に必要な高さ（PopupCard が測って知らせる）
  const [natural, setNatural] = useState<Record<string, number>>({});
  const onMeasure = useCallback((id: string, h: number) => {
    setNatural((prev) => (prev[id] === h ? prev : { ...prev, [id]: h }));
  }, []);

  // プランカードが出ていれば、その下から並べる
  const { planCardHeight } = usePlans();
  const columnTop = COLUMN_TOP + (planCardHeight > 0 ? planCardHeight + POPUP_GAP : 0);
  const available = Math.max(0, layoutHeight - columnTop - COLUMN_BOTTOM);
  const layout = layoutPopups(rows.length, available);
  const heights = rows.map((row) => Math.min(natural[row.item.id] ?? layout.height, layout.height));
  const contentHeight = heights.reduce((sum, h) => sum + h, 0) + Math.max(0, rows.length - 1) * POPUP_GAP;
  const maxScroll = Math.max(0, contentHeight - available);
  const offset = clampScroll(scroll, maxScroll);
  const step = (heights.length > 0 ? Math.max(...heights) : layout.height) + POPUP_GAP;
  const edgeX = COLUMN_LEFT + COLUMN_WIDTH;

  // 各カードの高さは、中身に必要な高さ（測った値）。列に収まらないときだけ、縮めた高さを上限にする
  const targets: Record<string, Anim> = {};
  let nextTop = 0;
  rows.forEach((row) => {
    const height = Math.min(natural[row.item.id] ?? layout.height, layout.height);
    targets[row.item.id] = {
      top: nextTop - offset,
      height,
      opacity: !row.exiting && shown.includes(row.item.id) ? 1 : 0,
    };
    nextTop += height + POPUP_GAP;
  });
  const anim = useAnimated(targets);

  const scrollBy = (delta: number) => setScroll(clampScroll(offset + delta, maxScroll));

  return (
    <div ref={rootRef} className="pointer-events-none absolute inset-0 z-10 overflow-hidden">
      {rows.length > 0 && (
        <div
          className="absolute overflow-hidden"
          style={{ left: COLUMN_LEFT, top: columnTop, bottom: COLUMN_BOTTOM, width: COLUMN_WIDTH }}
          onWheel={(e) => scrollBy(e.deltaY)}
        >
          {rows.map((row) => {
            const a = anim[row.item.id];
            return (
              <PopupCard
                key={row.item.id}
                page={row.item}
                top={a.top}
                height={a.height}
                opacity={a.opacity}
                interactive={!row.exiting}
                onMeasure={(h) => onMeasure(row.item.id, h)}
                onClose={() => onClose(row.item.id)}
              />
            );
          })}
          <ScrollButton direction="up" visible={offset > 0} onClick={() => scrollBy(-step)} />
          <ScrollButton direction="down" visible={offset < maxScroll} onClick={() => scrollBy(step)} />
        </div>
      )}

      <svg className="absolute inset-0 h-full w-full" aria-hidden>
        {rows.map((row) => {
          const point = points[row.item.id];
          const a = anim[row.item.id];
          if (!point || a.opacity <= 0) return null;
          const cardMid = columnTop + a.top + a.height / 2;
          const cy = Math.min(Math.max(cardMid, columnTop), columnTop + available);
          // 底辺を少しカードの中に入れて、カードの枠線を隠し、カードと一体に見せる
          const baseX = edgeX - 2;
          const tip = `${point.x},${point.y - PIN_HEAD_OFFSET}`;
          return (
            <PopupLine
              key={row.item.id}
              baseX={baseX}
              edgeX={edgeX}
              cy={cy}
              tip={tip}
              opacity={a.opacity}
            />
          );
        })}
      </svg>
    </div>
  );
}

// ポップアップとピンを結ぶ吹き出し線
function PopupLine({
  baseX,
  edgeX,
  cy,
  tip,
  opacity,
}: {
  baseX: number;
  edgeX: number;
  cy: number;
  tip: string; // ピンの頭の位置（"x,y"）
  opacity: number;
}) {
  return (
    <g opacity={opacity}>
      <polygon points={`${baseX},${cy - 7} ${baseX},${cy + 7} ${tip}`} fill="#e4e4e7" />
      {/* 縁取りは斜めの 2 辺だけ。カードと接する辺には付けない */}
      <polyline
        points={`${edgeX},${cy - 7} ${tip} ${edgeX},${cy + 7}`}
        fill="none"
        stroke="#d4d4d8"
        strokeWidth={1}
        strokeLinejoin="round"
      />
    </g>
  );
}

function ScrollButton({
  direction,
  visible,
  onClick,
}: {
  direction: "up" | "down";
  visible: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      tabIndex={visible ? 0 : -1}
      aria-label={direction === "up" ? "上へスクロール" : "下へスクロール"}
      className={`absolute left-1/2 z-10 flex h-7 w-12 -translate-x-1/2 items-center justify-center rounded-full bg-zinc-900/80 text-white shadow transition-opacity duration-300 ${
        visible ? "pointer-events-auto opacity-100" : "pointer-events-none opacity-0"
      } ${direction === "up" ? "top-1" : "bottom-1"}`}
    >
      {direction === "up" ? "▲" : "▼"}
    </button>
  );
}

// 場所の説明を入れる枠
function PopupCard({
  page,
  top,
  height,
  opacity,
  interactive,
  onMeasure,
  onClose,
}: {
  page: MapPage;
  top: number;
  height: number;
  opacity: number;
  interactive: boolean;
  onMeasure: (height: number) => void;
  onClose: () => void;
}) {
  // 中身に必要な高さを測って知らせる（上下の枠線と余白の 26px を足す）
  const innerRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = innerRef.current;
    if (!el) return;
    const report = () => onMeasure(Math.ceil(el.getBoundingClientRect().height) + 26);
    report();
    const observer = new ResizeObserver(report);
    observer.observe(el);
    return () => observer.disconnect();
  }, [onMeasure]);

  return (
    <div
      className={`absolute left-0 w-full overflow-hidden rounded-lg border border-zinc-300 bg-zinc-200 p-3 text-sm text-zinc-900 shadow-lg ${
        interactive ? "pointer-events-auto" : "pointer-events-none"
      }`}
      style={{ top, height, opacity }}
    >
      <div ref={innerRef} className="flex flex-col gap-1">
        <PlaceInfo page={page} onClose={onClose} />
      </div>
    </div>
  );
}
