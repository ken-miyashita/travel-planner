"use client";

import { useActionState } from "react";
import { tagSavedPages, type TagPagesState } from "../actions";

// まだタグを付けていないページがあるときだけ、一覧の上に出すボタン。1 回に最大 10 件ずつ付ける
export function TagPagesButton({ count }: { count: number }) {
  const [state, action, pending] = useActionState<TagPagesState>(tagSavedPages, {});
  return (
    <form action={action} className="flex flex-col items-start gap-2">
      <button type="submit" disabled={pending} className="button-secondary">
        {pending ? "タグを付けています…（1 分ほどかかることがあります）" : `タグを付ける（残り ${count} 件）`}
      </button>
      {state.error && <p className="text-sm text-red-700 dark:text-red-400">{state.error}</p>}
    </form>
  );
}
