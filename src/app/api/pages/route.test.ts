import { createClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { savePage } from "@/lib/save-page";
import { tagAfterSave } from "@/lib/tag-pages";
import { POST } from "./route";

vi.mock("@supabase/supabase-js", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/save-page", () => ({ savePage: vi.fn() }));
vi.mock("@/lib/tag-pages", () => ({ tagAfterSave: vi.fn() }));
// parseHttpUrl・parseTags は本物を使い、auth（Next.js の cookies など）だけモックにする
vi.mock("@/lib/auth", () => ({ requireUser: vi.fn() }));

const getUser = vi.fn();
const fakeClient = { auth: { getUser } };

function request(body: unknown, token: string | null = "good-token") {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (token) headers.authorization = `Bearer ${token}`;
  return new Request("https://app.example.com/api/pages", {
    method: "POST",
    headers,
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://test.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test");
  vi.mocked(createClient).mockReturnValue(fakeClient as never);
  getUser.mockReset().mockResolvedValue({ data: { user: { id: "user-1" } }, error: null });
  vi.mocked(savePage).mockResolvedValue({ ok: true, title: "金閣寺", related_places: ["金閣寺", "京都"] });
});

describe("POST /api/pages", () => {
  it("Supabase の設定がなければ 500", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");

    const res = await POST(request({ url: "https://example.com/" }));

    expect(res.status).toBe(500);
    expect(savePage).not.toHaveBeenCalled();
  });

  it("トークンがなければ 401 で、Supabase にもつながない", async () => {
    const res = await POST(request({ url: "https://example.com/" }, null));

    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "ログインしていません" });
    expect(createClient).not.toHaveBeenCalled();
  });

  it("Bearer 以外の形の Authorization なら 401", async () => {
    const req = new Request("https://app.example.com/api/pages", {
      method: "POST",
      headers: { authorization: "Basic abc" },
      body: "{}",
    });

    expect((await POST(req)).status).toBe(401);
  });

  it("トークンが正しくなければ 401 で、保存しない", async () => {
    getUser.mockResolvedValue({ data: { user: null }, error: { message: "invalid JWT" } });

    const res = await POST(request({ url: "https://example.com/" }, "bad-token"));

    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "ログインの期限が切れています" });
    expect(getUser).toHaveBeenCalledWith("bad-token");
    expect(savePage).not.toHaveBeenCalled();
  });

  it("トークンの本人として Supabase につなぐ", async () => {
    await POST(request({ url: "https://example.com/" }));

    expect(createClient).toHaveBeenCalledWith(
      "https://test.supabase.co",
      "sb_publishable_test",
      expect.objectContaining({ global: { headers: { Authorization: "Bearer good-token" } } }),
    );
  });

  it.each([
    ["http / https 以外の URL", { url: "javascript:alert(1)" }],
    ["URL がない", { title: "京都" }],
    ["URL が文字列でない", { url: 123 }],
    ["JSON でない", "not json"],
  ])("%s なら 400", async (_, body) => {
    const res = await POST(request(body));

    expect(res.status).toBe(400);
    expect(savePage).not.toHaveBeenCalled();
  });

  it("保存できたら 201 で、地名と関連地名を返す", async () => {
    const res = await POST(request({ url: " https://example.com/kinkaku ", title: " 金閣寺 ", related_places: "京都、紅葉" }));

    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ title: "金閣寺", related_places: ["金閣寺", "京都"] });
    expect(savePage).toHaveBeenCalledWith(fakeClient, "user-1", {
      url: "https://example.com/kinkaku",
      title: "金閣寺",
      related_places: ["京都", "紅葉"],
    });
  });

  it("保存できたら、あとでタグを付けるよう頼む", async () => {
    await POST(request({ url: "https://example.com/kinkaku" }));

    expect(tagAfterSave).toHaveBeenCalledWith(fakeClient, "https://example.com/kinkaku");
  });

  it("保存できなかったら、タグは付けない", async () => {
    vi.mocked(savePage).mockResolvedValue({ ok: false, error: "すでに取り込んであります", duplicate: true });

    await POST(request({ url: "https://example.com/" }));

    expect(tagAfterSave).not.toHaveBeenCalled();
  });

  it("地名と関連地名が文字列でなければ、空として扱う", async () => {
    await POST(request({ url: "https://example.com/", title: 1, related_places: ["京都"] }));

    expect(savePage).toHaveBeenCalledWith(fakeClient, "user-1", { url: "https://example.com/", title: "", related_places: [] });
  });

  it("保存できなかったら 422 で、理由を返す", async () => {
    vi.mocked(savePage).mockResolvedValue({ ok: false, error: "ページから地名を見つけられませんでした" });

    const res = await POST(request({ url: "https://example.com/" }));

    expect(res.status).toBe(422);
    expect(await res.json()).toEqual({ error: "ページから地名を見つけられませんでした" });
  });

  it("すでに取り込んであれば 409 で、そのことを返す", async () => {
    vi.mocked(savePage).mockResolvedValue({ ok: false, error: "すでに取り込んであります", duplicate: true });

    const res = await POST(request({ url: "https://example.com/" }));

    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "すでに取り込んであります" });
  });

  it("タグを送ってきたら、そのタグで保存し、AI によるタグ付けはしない", async () => {
    await POST(request({ url: "https://example.com/", title: "金閣寺", comment: "秋に", tags: ["秋", "寺社"] }));

    expect(savePage).toHaveBeenCalledWith(
      fakeClient,
      "user-1",
      expect.objectContaining({ comment: "秋に", tags: ["秋", "寺社"] }),
    );
    expect(tagAfterSave).not.toHaveBeenCalled();
  });
});
