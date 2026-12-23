import { beforeEach, describe, expect, it, vi } from "vitest";
import { createClient } from "@/lib/supabase/server";
import { synthesizeSpeech } from "@/lib/tts";
import { POST } from "./route";

vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/tts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/tts")>()),
  synthesizeSpeech: vi.fn(),
}));

const getUser = vi.fn();

function request(body: unknown) {
  return new Request("https://app.example.com/api/tts", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://test.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test");
  vi.stubEnv("GOOGLE_MAPS_SERVER_API_KEY", "test-key");
  vi.mocked(createClient).mockResolvedValue({ auth: { getUser } } as never);
  getUser.mockReset().mockResolvedValue({ data: { user: { id: "user-1" } }, error: null });
  vi.mocked(synthesizeSpeech).mockReset();
});

describe("POST /api/tts", () => {
  it("Supabase の設定がなければ 500 で、声にしない", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");

    const res = await POST(request({ text: "こんにちは。" }));

    expect(res.status).toBe(500);
    expect(synthesizeSpeech).not.toHaveBeenCalled();
  });

  it("読み上げのキーがなければ 503", async () => {
    vi.stubEnv("GOOGLE_MAPS_SERVER_API_KEY", "");

    const res = await POST(request({ text: "こんにちは。" }));

    expect(res.status).toBe(503);
    expect(synthesizeSpeech).not.toHaveBeenCalled();
  });

  it("ログインしていなければ 401 で、声にしない", async () => {
    getUser.mockResolvedValue({ data: { user: null }, error: { message: "no session" } });

    const res = await POST(request({ text: "こんにちは。" }));

    expect(res.status).toBe(401);
    expect(synthesizeSpeech).not.toHaveBeenCalled();
  });

  it.each([
    ["JSON でない", "{"],
    ["文がない", {}],
    ["長すぎる", { text: "あ".repeat(501) }],
  ])("%s なら 400", async (_, body) => {
    const res = await POST(request(body));

    expect(res.status).toBe(400);
    expect(synthesizeSpeech).not.toHaveBeenCalled();
  });

  it("声にできなければ 502", async () => {
    vi.mocked(synthesizeSpeech).mockResolvedValue(null);

    const res = await POST(request({ text: "こんにちは。" }));

    expect(res.status).toBe(502);
  });

  it("MP3 を返す", async () => {
    vi.mocked(synthesizeSpeech).mockResolvedValue(new Uint8Array([1, 2, 3]));

    const res = await POST(request({ text: " こんにちは。 " }));

    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("audio/mpeg");
    expect([...new Uint8Array(await res.arrayBuffer())]).toEqual([1, 2, 3]);
    expect(synthesizeSpeech).toHaveBeenCalledWith("こんにちは。");
  });
});
