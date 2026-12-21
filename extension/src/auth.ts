// 拡張機能のログイン状態。Supabase に直接ログインし、トークンを chrome.storage に保存する。
// パスワードは保存しない。

// 設定がないときに入れるアプリの URL（本番）
export const DEFAULT_APP_URL = "https://travel-planner-git-main-ken-system-design.vercel.app";

type Settings = { appUrl: string; supabaseUrl: string; supabaseKey: string };
type Session = { accessToken: string; refreshToken: string; expiresAt: number; email: string };

type TokenResponse = {
  access_token: string;
  refresh_token: string;
  expires_at?: number;
  expires_in: number;
  user?: { email?: string };
  error_description?: string;
  msg?: string;
};

export async function loadSettings(): Promise<Settings | null> {
  const { settings } = await chrome.storage.local.get("settings");
  return (settings as Settings | undefined) ?? null;
}

export async function loadSession(): Promise<Session | null> {
  const { session } = await chrome.storage.local.get("session");
  return (session as Session | undefined) ?? null;
}

function normalizeAppUrl(input: string) {
  const u = new URL(input.trim());
  return u.origin;
}

// アプリの URL から Supabase の接続情報を受け取り、メールとパスワードでログインする
export async function signIn(appUrlInput: string, email: string, password: string) {
  const appUrl = normalizeAppUrl(appUrlInput);
  const configRes = await fetch(`${appUrl}/api/config`);
  if (!configRes.ok) throw new Error(`アプリに接続できませんでした（HTTP ${configRes.status}）`);
  const config = (await configRes.json()) as { supabaseUrl: string; supabasePublishableKey: string };
  const settings: Settings = { appUrl, supabaseUrl: config.supabaseUrl, supabaseKey: config.supabasePublishableKey };

  const session = await requestToken(settings, "password", { email, password });
  await chrome.storage.local.set({ settings, session });
  return session;
}

// ログアウトでは、保存したアプリの URL も消す（次のログインではデフォルトの URL に戻る）
export async function signOut() {
  await chrome.storage.local.remove(["session", "settings"]);
}

// 使えるアクセストークンを返す。期限が近ければ更新する。ログインしていなければ null。
export async function getAccessToken(): Promise<{ token: string; settings: Settings } | null> {
  const [settings, session] = await Promise.all([loadSettings(), loadSession()]);
  if (!settings || !session) return null;
  if (session.expiresAt - 60 > Date.now() / 1000) return { token: session.accessToken, settings };

  try {
    const refreshed = await requestToken(settings, "refresh_token", { refresh_token: session.refreshToken });
    await chrome.storage.local.set({ session: refreshed });
    return { token: refreshed.accessToken, settings };
  } catch {
    // トークンを更新できないときは、ログイン状態だけ消す。アプリの URL は残す
    await chrome.storage.local.remove("session");
    return null;
  }
}

async function requestToken(settings: Settings, grantType: "password" | "refresh_token", body: object): Promise<Session> {
  const res = await fetch(`${settings.supabaseUrl}/auth/v1/token?grant_type=${grantType}`, {
    method: "POST",
    headers: { apikey: settings.supabaseKey, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await res.json()) as TokenResponse;
  if (!res.ok) throw new Error(data.error_description ?? data.msg ?? `ログインできませんでした（HTTP ${res.status}）`);
  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    expiresAt: data.expires_at ?? Math.floor(Date.now() / 1000) + data.expires_in,
    email: data.user?.email ?? "",
  };
}
