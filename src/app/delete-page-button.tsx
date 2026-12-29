"use client";

import { useFormStatus } from "react-dom";

// 保存した場所の削除ボタン。<form action> の中に置くと、削除している間は「削除中…」に変わって押せなくなる
export function DeletePageButton() {
  const { pending } = useFormStatus();

  return (
    <button type="submit" disabled={pending} className="button-secondary text-red-700 dark:text-red-400">
      {pending ? "削除中…" : "削除"}
    </button>
  );
}
