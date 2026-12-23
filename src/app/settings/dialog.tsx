"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

// ボタンを押すとモーダルダイアログを開き、中に children を表示する。
export function DialogButton({
  label,
  title,
  children,
}: {
  label: string;
  title: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="button-secondary">
        {label}
      </button>
      <dialog
        ref={ref}
        aria-label={title}
        onClose={() => setOpen(false)}
        onClick={(e) => {
          if (e.target === ref.current) setOpen(false); // 外側（背景）を押したら閉じる
        }}
        className="m-auto w-full max-w-sm rounded-xl bg-background p-6 text-foreground shadow-2xl backdrop:bg-black/40"
      >
        <div className="flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold">{title}</h2>
            <button type="button" onClick={() => setOpen(false)} className="text-sm underline">
              閉じる
            </button>
          </div>
          {open && children}
        </div>
      </dialog>
    </>
  );
}
