"use client";

import { useActionState, type ReactNode } from "react";
import { signIn, type LoginState } from "./actions";

// children は、フォームと一緒に送る隠しの欄
export function LoginForm({ children }: { children?: ReactNode }) {
  const [state, action, pending] = useActionState<LoginState, FormData>(signIn, {});

  return (
    <form action={action} className="flex flex-col gap-4">
      {children}
      <label className="flex flex-col gap-1">
        <span className="text-sm">メールアドレス</span>
        <input name="email" type="email" autoComplete="email" required className="input" />
      </label>
      <label className="flex flex-col gap-1">
        <span className="text-sm">パスワード</span>
        <input name="password" type="password" autoComplete="current-password" required className="input" />
      </label>
      {state.error && <p className="text-sm text-red-700 dark:text-red-400">{state.error}</p>}
      <button type="submit" disabled={pending} className="button">
        {pending ? "ログイン中…" : "ログイン"}
      </button>
    </form>
  );
}
