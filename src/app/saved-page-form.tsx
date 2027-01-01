"use client";

import Link from "next/link";
import { useActionState, useEffect, useState } from "react";
import type { FormState } from "./actions";
import type { PreviewResult } from "@/lib/preview-page";
import { TagField } from "./tag-field";

type Props = {
  action: (prev: FormState, formData: FormData) => Promise<FormState>;
  submitLabel: string;
  defaults?: { title: string; url: string; related_places: string[]; comment: string; tags: string[] };
  titleOptional?: boolean; // 保存のときは地名と関連地名を空にでき、空なら AI がページから決める
  tagOptions?: string[]; // 今あるタグの一覧。指定するとタグ欄を出す（編集のとき）
  // 指定すると（登録のとき）、URL が入ったらすぐ AI が地名とタグを調べ、フォームに入れる。人が直してから保存できる
  preview?: (url: string) => Promise<PreviewResult>;
  cancelHref?: string; // 指定すると「キャンセル」ボタンを出す
};

const isHttpUrl = (s: string) => /^https?:\/\/\S+$/i.test(s.trim());

// 保存と編集で共通のフォーム（地名・URL・関連地名。編集ではタグも）
export function SavedPageForm({ action, submitLabel, defaults, titleOptional, tagOptions, preview, cancelHref }: Props) {
  const [state, formAction, pending] = useActionState(action, {});
  const [url, setUrl] = useState(defaults?.url ?? "");
  const [title, setTitle] = useState(defaults?.title ?? "");
  const [related, setRelated] = useState(defaults?.related_places.join(", ") ?? "");
  // AI の結果（タグ欄の選択肢と選択）。null はまだ調べていない
  const [suggested, setSuggested] = useState<{ tags: string[]; options: string[]; version: number } | null>(null);
  const [status, setStatus] = useState<{ kind: "loading" } | { kind: "error"; message: string } | { kind: "done" } | null>(null);

  // URL が変わったら、少し待ってから AI に調べてもらう。古い結果は捨てる
  useEffect(() => {
    if (!preview || !isHttpUrl(url)) return;
    let stale = false;
    const timer = setTimeout(async () => {
      setStatus({ kind: "loading" });
      try {
        const result = await preview(url.trim());
        if (stale) return;
        if (!result.ok) {
          setStatus({ kind: "error", message: result.error });
          return;
        }
        setTitle(result.title);
        setRelated(result.related_places.join(", "));
        setSuggested((prev) => ({ tags: result.tags, options: result.tagOptions, version: (prev?.version ?? 0) + 1 }));
        setStatus({ kind: "done" });
      } catch {
        if (!stale) setStatus({ kind: "error", message: "AI の結果を取れませんでした。自分で入れてください" });
      }
    }, 600);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [url, preview]);

  const loading = status?.kind === "loading";

  return (
    <form action={formAction} className="flex flex-col gap-3">
      <label className="flex flex-col gap-1">
        <span className="text-sm">URL</span>
        <input
          name="url"
          type="url"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          required
          className="input"
          placeholder="https://..."
        />
      </label>
      {preview && status?.kind === "loading" && (
        <p className="text-sm text-zinc-600 dark:text-zinc-400" role="status">
          ページを読んで、地名とタグを調べています…
        </p>
      )}
      {preview && status?.kind === "done" && (
        <p className="text-sm text-zinc-600 dark:text-zinc-400" role="status">
          AI が見つけた地名とタグです。直してから保存できます。
        </p>
      )}
      {preview && status?.kind === "error" && (
        <p className="text-sm text-red-700 dark:text-red-400" role="status">
          {status.message}
        </p>
      )}
      <label className="flex flex-col gap-1">
        <span className="text-sm">地名（タイトル）{titleOptional && !preview && "（空なら AI がページから決めます）"}</span>
        <input
          name="title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          required={!titleOptional}
          className="input"
          placeholder="京都"
        />
      </label>
      <label className="flex flex-col gap-1">
        <span className="text-sm">関連地名（カンマか「、」で区切る）{titleOptional && !preview && "（空なら AI がページから決めます）"}</span>
        <input name="related_places" value={related} onChange={(e) => setRelated(e.target.value)} className="input" placeholder="嵐山, 清水寺" />
      </label>
      <label className="flex flex-col gap-1">
        <span className="text-sm">コメント（自由なメモ。AI が探すときにも使います）</span>
        <textarea name="comment" defaultValue={defaults?.comment} rows={3} className="input" placeholder="例: 秋に家族で行きたい。駐車場あり" />
      </label>
      {tagOptions && <TagField options={tagOptions} selected={defaults?.tags ?? []} />}
      {suggested && (
        <>
          <input type="hidden" name="tags_reviewed" value="1" />
          <TagField key={suggested.version} options={suggested.options} selected={suggested.tags} />
        </>
      )}
      {state.error && <p className="text-sm text-red-700 dark:text-red-400">{state.error}</p>}
      <div className="flex gap-3">
        <button type="submit" disabled={pending || loading} className="button">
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
