"use client";

import Link from "next/link";
import { useActionState } from "react";
import type { FormState } from "./actions";
import { TagField } from "./tag-field";

type Props = {
  action: (prev: FormState, formData: FormData) => Promise<FormState>;
  submitLabel: string;
  defaults?: { title: string; url: string; related_places: string[]; comment: string; tags: string[] };
  titleOptional?: boolean; // 保存のときは地名と関連地名を空にでき、AI がページから決める
  tagOptions?: string[]; // 今あるタグの一覧。指定するとタグ欄を出す（編集のとき。保存のときは AI があとで付ける）
  cancelHref?: string; // 指定すると「キャンセル」ボタンを出す
};

// 保存と編集で共通のフォーム（地名・URL・関連地名。編集ではタグも）
export function SavedPageForm({ action, submitLabel, defaults, titleOptional, tagOptions, cancelHref }: Props) {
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
      <label className="flex flex-col gap-1">
        <span className="text-sm">コメント（自由なメモ。AI が探すときにも使います）</span>
        <textarea name="comment" defaultValue={defaults?.comment} rows={3} className="input" placeholder="例: 秋に家族で行きたい。駐車場あり" />
      </label>
      {tagOptions && <TagField options={tagOptions} selected={defaults?.tags ?? []} />}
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
