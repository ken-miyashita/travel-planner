import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_APP_URL, getAccessToken, signOut } from "./auth";

let store: Record<string, unknown>;

beforeEach(() => {
  store = {};
  vi.stubGlobal("chrome", {
    storage: {
      local: {
        get: async (key: string) => (key in store ? { [key]: store[key] } : {}),
        set: async (items: Record<string, unknown>) => void Object.assign(store, items),
        remove: async (keys: string | string[]) => {
          for (const k of [keys].flat()) delete store[k];
        },
      },
    },
  });
});

describe("DEFAULT_APP_URL", () => {
  it("本番の URL（末尾のスラッシュなし）", () => {
    expect(DEFAULT_APP_URL).toBe("https://travel-planner-git-main-ken-system-design.vercel.app");
  });
});

describe("signOut", () => {
  it("ログイン状態とアプリの URL の両方を消す", async () => {
    store = { session: { accessToken: "a" }, settings: { appUrl: "https://preview.example" } };
    await signOut();
    expect(store).toEqual({});
  });
});

describe("getAccessToken", () => {
  it("トークンの更新に失敗したら、ログイン状態だけ消してアプリの URL は残す", async () => {
    const settings = { appUrl: "https://preview.example", supabaseUrl: "https://s.example", supabaseKey: "k" };
    store = { settings, session: { accessToken: "a", refreshToken: "r", expiresAt: 0, email: "e" } };
    vi.stubGlobal("fetch", async () => ({ ok: false, status: 400, json: async () => ({ msg: "bad" }) }));
    expect(await getAccessToken()).toBeNull();
    expect(store).toEqual({ settings });
  });
});
