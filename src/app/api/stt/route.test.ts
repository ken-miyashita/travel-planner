import { beforeEach, describe, expect, it, vi } from "vitest";
import { transcribeSpeech } from "@/lib/stt";
import { MAX_STT_BYTES } from "@/lib/stt-format";
import { createClient } from "@/lib/supabase/server";
import { POST } from "./route";

vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/stt", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/stt")>()),
  transcribeSpeech: vi.fn(),
}));

const getUser = vi.fn();
const request = (bytes: number) => new Request("https://app.example.com/api/stt", { method: "POST", body: new Uint8Array(bytes) });

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://test.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test");
  vi.stubEnv("GOOGLE_MAPS_SERVER_API_KEY", "test-key");
  vi.mocked(createClient).mockResolvedValue({ auth: { getUser } } as never);
  getUser.mockReset().mockResolvedValue({ data: { user: { id: "user-1" } }, error: null });
  vi.mocked(transcribeSpeech).mockReset().mockResolvedValue("金沢");
});

describe("POST /api/stt", () => {
  it("文字を返す。言葉がなければ空文字", async () => {
    expect(await (await POST(request(4))).json()).toEqual({ text: "金沢" });
    vi.mocked(transcribeSpeech).mockResolvedValue("");
    const res = await POST(request(4));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ text: "" });
  });

  it("ログインしていなければ 401 で、Google に送らない", async () => {
    getUser.mockResolvedValue({ data: { user: null }, error: { message: "no session" } });
    expect((await POST(request(4))).status).toBe(401);
    expect(transcribeSpeech).not.toHaveBeenCalled();
  });

  it("キーがなければ 503", async () => {
    vi.stubEnv("GOOGLE_MAPS_SERVER_API_KEY", "");
    expect((await POST(request(4))).status).toBe(503);
  });

  it.each([
    ["空", 0, 400],
    ["16 ビットの区切りに合わない", 3, 400],
    ["長すぎる", MAX_STT_BYTES + 2, 413],
  ])("%s録音は、Google に送らない", async (_, bytes, status) => {
    expect((await POST(request(bytes))).status).toBe(status);
    expect(transcribeSpeech).not.toHaveBeenCalled();
  });

  it("文字にできなければ 502", async () => {
    vi.mocked(transcribeSpeech).mockResolvedValue(null);
    expect((await POST(request(4))).status).toBe(502);
  });
});
