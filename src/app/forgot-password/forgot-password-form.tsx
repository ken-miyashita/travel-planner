"use client";

import { useActionState } from "react";
import { requestPasswordReset, type ForgotPasswordState } from "./actions";

export function ForgotPasswordForm() {
  const [state, action, pending] = useActionState<ForgotPasswordState, FormData>(
    requestPasswordReset,
    {},
  );

  if (state.sent) {
    return (
      <p className="text-sm">
        登録されているアドレスなら、パスワード再設定のメールを送りました。メールのリンクを、このブラウザで開いて、新しいパスワードを決めてください。
      </p>
    );
  }

  return (
    <form action={action} className="flex flex-col gap-4">
      <label className="flex flex-col gap-1">
        <span className="text-sm">メールアドレス</span>
        <input name="email" type="email" autoComplete="email" required className="input" />
      </label>
      {state.error && <p className="text-sm text-red-700 dark:text-red-400">{state.error}</p>}
      <button type="submit" disabled={pending} className="button">
        {pending ? "送信中…" : "再設定のメールを送る"}
      </button>
    </form>
  );
}
