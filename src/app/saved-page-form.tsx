"use client";

import { useActionState, useEffect, useRef } from "react";
import type { FormState } from "./actions";

type Props = {
  action: (prev: FormState, formData: FormData) => Promise<FormState>;
  submitLabel: string;
  defaults?: { title: string; url: string; tags: string[] };
  resetOnSuccess?: boolean;
  titleOptional?: boolean; // 保存のときは地名とタグを空にでき、AI がページから決める
};

// 保存と編集で共通のフォーム（地名・URL・タグ）
export function SavedPageForm({ action, submitLabel, defaults, resetOnSuccess, titleOptional }: Props) {
  const [state, formAction, pending] = useActionState(action, {});
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (resetOnSuccess && state.ok) formRef.current?.reset();
  }, [state, resetOnSuccess]);

  return (
    <form ref={formRef} action={formAction} className="flex flex-col gap-3">
      <label className="flex flex-col gap-1">
        <span className="text-sm">URL</span>
        <input name="url" type="url" defaultValue={defaults?.url} required className="input" placeholder="https://..." />
      </label>
      <label className="flex flex-col gap-1">
        <span className="text-sm">地名（タイトル）{titleOptional && "（空なら AI がページから決めます）"}</span>
        <input name="title" defaultValue={defaults?.title} required={!titleOptional} className="input" placeholder="京都" />
      </label>
      <label className="flex flex-col gap-1">
        <span className="text-sm">タグ（カンマか「、」で区切る）{titleOptional && "（空なら AI がページから決めます）"}</span>
        <input name="tags" defaultValue={defaults?.tags.join(", ")} className="input" placeholder="嵐山, 清水寺" />
      </label>
      {state.error && <p className="text-sm text-red-700 dark:text-red-400">{state.error}</p>}
      <div>
        <button type="submit" disabled={pending} className="button">
          {pending ? (titleOptional ? "ページを読んでいます…" : "送信中…") : submitLabel}
        </button>
      </div>
    </form>
  );
}
