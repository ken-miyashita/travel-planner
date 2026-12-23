import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createClient } from "@/lib/supabase/server";
import { GET } from "./route";

vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));

const verifyOtp = vi.fn();
const exchangeCodeForSession = vi.fn();

function request(query: string) {
  return new NextRequest(`https://app.example.com/auth/confirm${query}`);
}

beforeEach(() => {
  vi.mocked(createClient).mockResolvedValue({ auth: { verifyOtp, exchangeCodeForSession } } as never);
  verifyOtp.mockReset().mockResolvedValue({ data: {}, error: null });
  exchangeCodeForSession.mockReset().mockResolvedValue({ data: {}, error: null });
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

  it("標準のメールから戻ってきた code なら、セッションを作って新しいパスワードの画面に送る", async () => {
    const res = await GET(request("?code=xyz"));

    expect(exchangeCodeForSession).toHaveBeenCalledWith("xyz");
    expect(verifyOtp).not.toHaveBeenCalled();
    expect(res.headers.get("location")).toBe("https://app.example.com/reset-password");
  });

  it("code を確かめられなければ（別のブラウザで開いたときなど）、メールを送り直す画面に戻す", async () => {
    exchangeCodeForSession.mockResolvedValue({ data: {}, error: { message: "code verifier not found" } });

    const res = await GET(request("?code=xyz"));

    expect(res.headers.get("location")).toBe("https://app.example.com/forgot-password?error=link");
  });

  it("Supabase がエラーで戻してきたら（期限切れなど）、メールを送り直す画面に戻す", async () => {
    const res = await GET(request("?error=access_denied&error_code=otp_expired"));

    expect(exchangeCodeForSession).not.toHaveBeenCalled();
    expect(res.headers.get("location")).toBe("https://app.example.com/forgot-password?error=link");
  });
});
