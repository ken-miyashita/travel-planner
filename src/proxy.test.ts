import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import manifest from "./app/manifest";
import { pathAfterLogin, readShare } from "./lib/share-target";
import { config, proxy } from "./proxy";

const mocks = vi.hoisted(() => ({ claims: null as object | null }));
vi.mock("@/lib/supabase/env", () => ({ getSupabaseEnv: () => ({ url: "https://db.example", publishableKey: "key" }) }));
vi.mock("@supabase/ssr", () => ({
  createServerClient: () => ({ auth: { getClaims: async () => ({ data: mocks.claims && { claims: mocks.claims } }) } }),
}));

const open = (path: string) => proxy(new NextRequest(`https://app.example${path}`));

beforeEach(() => {
  mocks.claims = null;
});

describe("ログインの転送", () => {
  it("ログインが切れていても、共有された URL を失わずに登録画面へ戻れる", async () => {
    const shared = "/register?title=A&text=" + encodeURIComponent("https://example.com/a?x=1&y=2");
    const login = new URL((await open(shared)).headers.get("location")!);
    expect(login.pathname).toBe("/login");
    const back = new URL(pathAfterLogin(login.searchParams.get("next")), "https://app.example");
    expect(back.pathname).toBe("/register");
    expect(readShare(Object.fromEntries(back.searchParams))).toEqual({ url: "https://example.com/a?x=1&y=2" });
  });
  it("ほかの画面では、戻り先を付けない", async () => {
    expect((await open("/settings?a=1")).headers.get("location")).toBe("https://app.example/login");
    expect((await open("/register")).headers.get("location")).toBe("https://app.example/login");
  });
  it("ログインしていれば、そのまま開く", async () => {
    mocks.claims = { sub: "u" };
    expect((await open("/register?text=a")).headers.get("location")).toBeNull();
  });
});

describe("アプリの情報（manifest）", () => {
  const matcher = new RegExp(`^${config.matcher[0]}$`);
  it("manifest とアイコンは、ログインなしで読める", () => {
    expect(matcher.test("/manifest.webmanifest")).toBe(false);
    for (const icon of manifest().icons ?? []) expect(matcher.test(icon.src)).toBe(false);
  });
  it("画面は、これまでどおりログインを確かめる", () => {
    for (const path of ["/", "/register", "/settings"]) expect(matcher.test(path)).toBe(true);
  });
});
