"use client";

import { useLayoutEffect, useRef, type PointerEvent, type ReactNode } from "react";
import { nextSize, snapSize, type KeyboardArea, type SheetHeights, type SheetSize } from "@/lib/map-sheet";

// 下のシート（docs/ui-components.md）: 画面の下から引き出す枠。小・中・大の大きさを持つ。何を入れるかは知らない。
export function BottomSheet({
  label,
  size,
  heights,
  dragHeight,
  onSize,
  onDrag,
  onContentHeight,
  scrollKey,
  tabs,
  fill = false,
  keyboard = null,
  children,
}: {
  label: string;
  size: SheetSize;
  heights: SheetHeights;
  dragHeight: number | null;
  onSize: (size: SheetSize) => void;
  onDrag: (height: number | null) => void;
  onContentHeight: (height: number) => void;
  scrollKey: string; // 変わったら、中身を上から見せる
  tabs: ReactNode;
  fill?: boolean; // 中身が、シートの高さいっぱいに自分で並び、スクロールも自分でする
  keyboard?: KeyboardArea | null; // キーボードが出ているとき: その上の、見えている範囲いっぱいに広げる
  children: ReactNode;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);

  // 中身に必要な高さを知らせる。「大」は中身が増える（プラン詳細）ので測らず、「中」に戻したときに測り直す
  useLayoutEffect(() => {
    const el = contentRef.current;
    if (!el || size === "large") return;
    const report = () => onContentHeight(el.offsetHeight);
    report();
    const observer = new ResizeObserver(report);
    observer.observe(el);
    return () => observer.disconnect();
  }, [size, scrollKey, onContentHeight]);

  // 「小」は見出しだけを見せるので、いつも上から
  useLayoutEffect(() => {
    scrollRef.current?.scrollTo(0, 0);
  }, [scrollKey, size]);

  return (
    <section
      aria-label={label}
      className={`absolute inset-x-0 flex flex-col overflow-hidden bg-white text-sm text-zinc-900 shadow-[0_-3px_14px_rgba(0,0,0,0.25)] dark:bg-zinc-950 dark:text-zinc-100 ${
        keyboard ? "z-50" : "bottom-0 z-10 rounded-t-2xl"
      } ${
        dragHeight === null && !keyboard ? "transition-[height] duration-200 motion-reduce:transition-none" : ""
      }`}
      style={keyboard ? { bottom: keyboard.bottom, height: keyboard.height } : { height: dragHeight ?? heights[size] }}
    >
      {!keyboard && <SheetHandle size={size} heights={heights} dragHeight={dragHeight} onSize={onSize} onDrag={onDrag} />}
      {!keyboard?.compact && tabs}
      {fill ? (
        <div className="flex min-h-0 flex-1 flex-col">{children}</div>
      ) : (
        <div ref={scrollRef} className={`min-h-0 flex-1 overscroll-contain ${size === "small" ? "overflow-hidden" : "overflow-y-auto"}`}>
          <div ref={contentRef} className="px-4 pb-4">
            {children}
          </div>
        </div>
      )}
    </section>
  );
}

const TAP_SLOP_PX = 6; // これより動かなければ、押したとみなす

// つまみ: 上下に動かすか、押して、シートの大きさを変える
function SheetHandle({
  size,
  heights,
  dragHeight,
  onSize,
  onDrag,
}: {
  size: SheetSize;
  heights: SheetHeights;
  dragHeight: number | null;
  onSize: (size: SheetSize) => void;
  onDrag: (height: number | null) => void;
}) {
  const startRef = useRef<{ y: number; height: number } | null>(null);
  const draggedRef = useRef(false);

  const down = (e: PointerEvent<HTMLButtonElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    startRef.current = { y: e.clientY, height: heights[size] };
    draggedRef.current = false;
  };
  const move = (e: PointerEvent<HTMLButtonElement>) => {
    const start = startRef.current;
    if (!start) return;
    const dy = start.y - e.clientY;
    if (!draggedRef.current && Math.abs(dy) < TAP_SLOP_PX) return;
    draggedRef.current = true;
    onDrag(Math.min(heights.large, Math.max(heights.small, start.height + dy)));
  };
  const end = () => {
    startRef.current = null;
    if (dragHeight === null) return;
    onSize(snapSize(dragHeight, heights));
    onDrag(null);
  };
  const cancel = () => {
    startRef.current = null;
    onDrag(null);
  };

  return (
    <button
      type="button"
      aria-label={size === "medium" ? "シートを広げる" : size === "large" ? "シートを縮める" : "シートを開く"}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={end}
      onPointerCancel={cancel}
      onClick={() => {
        // 動かしたあとの click は、押したことにしない
        if (!draggedRef.current) onSize(nextSize(size));
        draggedRef.current = false;
      }}
      // 高さは map-sheet.ts の HANDLE_HEIGHT（28px）とそろえる
      className="flex h-7 w-full flex-none cursor-grab touch-none items-center justify-center"
    >
      <span aria-hidden className="h-1.5 w-11 rounded-full bg-zinc-400 dark:bg-zinc-600" />
    </button>
  );
}
