"use client";

import { useActionState } from "react";
import { MIN_PASSWORD_LENGTH } from "@/lib/password";
import { changePassword, type ChangePasswordState } from "./actions";

export function ChangePasswordForm() {
  const [state, action, pending] = useActionState<ChangePasswordState, FormData>(changePassword, {});

  return (
    <form action={action} className="flex flex-col gap-4">
      <label className="flex flex-col gap-1">
        <span className="text-sm">今のパスワード</span>
        <input name="current" type="password" autoComplete="current-password" required className="input" />
      </label>
      <label className="flex flex-col gap-1">
        <span className="text-sm">新しいパスワード（{MIN_PASSWORD_LENGTH} 文字以上）</span>
        <input
          name="password"
          type="password"
          autoComplete="new-password"
          minLength={MIN_PASSWORD_LENGTH}
          required
          className="input"
        />
      </label>
      <label className="flex flex-col gap-1">
        <span className="text-sm">新しいパスワード（確認）</span>
        <input
          name="confirm"
          type="password"
          autoComplete="new-password"
          minLength={MIN_PASSWORD_LENGTH}
          required
          className="input"
        />
      </label>
      {state.error && <p className="text-sm text-red-700 dark:text-red-400">{state.error}</p>}
      <button type="submit" disabled={pending} className="button">
        {pending ? "変更中…" : "パスワードを変える"}
      </button>
    </form>
  );
}
