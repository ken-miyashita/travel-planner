"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

const ITEMS = [
  { href: "/register", label: "Web ページ登録" },
  { href: "/list", label: "Web ページ一覧" },
  { href: "/trips", label: "旅行一覧" },
  { href: "/settings", label: "設定" },
];

// 左上のハンバーガーメニュー。押すと 4 つの項目を縦に出す。
export function Menu() {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="absolute pointer-events-none top-4 left-4 z-20 flex flex-col items-start gap-2">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="メニュー"
        aria-expanded={open}
        className="pointer-events-auto flex h-11 w-11 items-center justify-center rounded-full bg-white/90 text-zinc-800 shadow-lg dark:bg-zinc-900/90 dark:text-zinc-200"
      >
        <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
          <path d="M3 5h14M3 10h14M3 15h14" />
        </svg>
      </button>
      {/* 閉じている間も置いておき、フェードイン・フェードアウトで出入りさせる */}
      <nav
        aria-label="メニュー"
        aria-hidden={!open}
        inert={!open}
        className={`flex min-w-44 flex-col overflow-hidden rounded-xl border border-zinc-400 bg-white/95 text-sm text-zinc-800 shadow-lg transition-opacity duration-300 ease-in-out dark:border-zinc-500 dark:bg-zinc-900/95 dark:text-zinc-200 ${
          open ? "pointer-events-auto opacity-100" : "pointer-events-none opacity-0"
        }`}
      >
        {ITEMS.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            onClick={() => setOpen(false)}
            className="px-4 py-2.5 hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
            {item.label}
          </Link>
        ))}
      </nav>
    </div>
  );
}
