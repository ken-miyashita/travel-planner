import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createClient } from "@/lib/supabase/server";
import { GET } from "./route";

vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));

const verifyOtp = vi.fn();

function request(query: string) {
  return new NextRequest(`https://app.example.com/auth/confirm${query}`);
}

beforeEach(() => {
  vi.mocked(createClient).mockResolvedValue({ auth: { verifyOtp } } as never);
  verifyOtp.mockReset().mockResolvedValue({ data: {}, error: null });
});

describe("GET /auth/confirm", () => {
  it("正しいリンクなら、新しいパスワードを決める画面に送る", async () => {
    const res = await GET(request("?token_hash=abc&type=recovery"));

    expect(verifyOtp).toHaveBeenCalledWith({ type: "recovery", token_hash: "abc" });
    expect(res.headers.get("location")).toBe("https://app.example.com/reset-password");
  });

  it("確かめられなければ、メールを送り直す画面に戻す", async () => {
    verifyOtp.mockResolvedValue({ data: {}, error: { message: "expired" } });

    const res = await GET(request("?token_hash=abc&type=recovery"));

    expect(res.headers.get("location")).toBe("https://app.example.com/forgot-password?error=link");
  });

  it("再設定以外の type は、Supabase に問い合わせずに戻す", async () => {
    const res = await GET(request("?token_hash=abc&type=signup"));

    expect(verifyOtp).not.toHaveBeenCalled();
    expect(res.headers.get("location")).toBe("https://app.example.com/forgot-password?error=link");
  });

  it("token_hash がなければ戻す", async () => {
    const res = await GET(request("?type=recovery"));

    expect(verifyOtp).not.toHaveBeenCalled();
    expect(res.headers.get("location")).toBe("https://app.example.com/forgot-password?error=link");
  });
});
