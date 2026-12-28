"use client";

import Link from "next/link";
import { useActionState } from "react";
import type { FormState } from "./actions";

type Props = {
  action: (prev: FormState, formData: FormData) => Promise<FormState>;
  submitLabel: string;
  defaults?: { title: string; url: string; related_places: string[] };
  titleOptional?: boolean; // 保存のときは地名と関連地名を空にでき、AI がページから決める
  cancelHref?: string; // 指定すると「キャンセル」ボタンを出す
};

// 保存と編集で共通のフォーム（地名・URL・関連地名）
export function SavedPageForm({ action, submitLabel, defaults, titleOptional, cancelHref }: Props) {
  const [state, formAction, pending] = useActionState(action, {});

  return (
    <form action={formAction} className="flex flex-col gap-3">
      <label className="flex flex-col gap-1">
        <span className="text-sm">URL</span>
        <input name="url" type="url" defaultValue={defaults?.url} required className="input" placeholder="https://..." />
      </label>
      <label className="flex flex-col gap-1">
        <span className="text-sm">地名（タイトル）{titleOptional && "（空なら AI がページから決めます）"}</span>
        <input name="title" defaultValue={defaults?.title} required={!titleOptional} className="input" placeholder="京都" />
      </label>
      <label className="flex flex-col gap-1">
        <span className="text-sm">関連地名（カンマか「、」で区切る）{titleOptional && "（空なら AI がページから決めます）"}</span>
        <input name="related_places" defaultValue={defaults?.related_places.join(", ")} className="input" placeholder="嵐山, 清水寺" />
      </label>
      {state.error && <p className="text-sm text-red-700 dark:text-red-400">{state.error}</p>}
      <div className="flex gap-3">
        <button type="submit" disabled={pending} className="button">
          {pending ? (titleOptional ? "ページを読んでいます…" : "送信中…") : submitLabel}
        </button>
        {cancelHref && (
          <Link href={cancelHref} className="button-secondary">
            キャンセル
          </Link>
        )}
      </div>
    </form>
  );
}
