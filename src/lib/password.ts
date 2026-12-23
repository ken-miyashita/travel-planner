// パスワードの再設定・変更で使う、外部を呼ばない小さな判断をまとめる。

export const MIN_PASSWORD_LENGTH = 8;

// 新しいパスワードを確かめる。問題なければ null、あれば画面に出す文を返す。
export function validateNewPassword(password: string, confirm: string): string | null {
  if (password.length < MIN_PASSWORD_LENGTH) {
    return `パスワードは ${MIN_PASSWORD_LENGTH} 文字以上にしてください`;
  }
  if (password !== confirm) return "確認用のパスワードが一致しません";
  return null;
}

// メールのリンクから入ったセッションとみなす認証方法（JWT の amr）。
// このアプリはパスワードでしかログインしないので、これらはパスワード再設定のメールからだけ付く。
const EMAIL_LINK_METHODS = new Set(["otp", "recovery", "magiclink"]);

// メールのリンクで本人確認してから、この秒数のうちなら、今のパスワードなしで再設定できる。
export const RECOVERY_WINDOW_SECONDS = 60 * 60;

type AmrEntry = string | { method: string; timestamp?: number };

// 今のセッションが、再設定メールのリンクで最近作られたものかを判断する。
// ログインしたままの画面をほかの人が触っても、今のパスワードを知らなければ変えられないようにするため。
export function isRecentRecoverySession(amr: unknown, nowSeconds: number): boolean {
  if (!Array.isArray(amr)) return false;
  return (amr as AmrEntry[]).some((entry) => {
    if (typeof entry !== "object" || entry === null) return false;
    if (!EMAIL_LINK_METHODS.has(entry.method)) return false;
    if (typeof entry.timestamp !== "number") return false;
    const age = nowSeconds - entry.timestamp;
    return age >= 0 && age <= RECOVERY_WINDOW_SECONDS;
  });
}

type ClaimsReader = {
  auth: { getClaims(): Promise<{ data: { claims?: { amr?: unknown } } | null }> };
};

// ログイン中のセッションが、再設定メールのリンクで最近作られたものかを Supabase に確かめる。
export async function hasRecentRecoverySession(supabase: ClaimsReader): Promise<boolean> {
  const { data } = await supabase.auth.getClaims();
  return isRecentRecoverySession(data?.claims?.amr, Math.floor(Date.now() / 1000));
}
