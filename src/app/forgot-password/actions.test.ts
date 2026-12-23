import { headers } from "next/headers";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createClient } from "@/lib/supabase/server";
import { requestPasswordReset } from "./actions";

vi.mock("next/headers", () => ({ headers: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));

const resetPasswordForEmail = vi.fn();

function form(email: string) {
  const data = new FormData();
  data.set("email", email);
  return data;
}

beforeEach(() => {
  vi.mocked(headers).mockResolvedValue(new Headers({ origin: "https://preview.example.com" }) as never);
  vi.mocked(createClient).mockResolvedValue({ auth: { resetPasswordForEmail } } as never);
  resetPasswordForEmail.mockReset().mockResolvedValue({ data: {}, error: null });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("requestPasswordReset", () => {
  it("開いているアプリの URL に戻るリンクでメールを送る", async () => {
    const state = await requestPasswordReset({}, form(" me@example.com "));

    expect(resetPasswordForEmail).toHaveBeenCalledWith("me@example.com", {
      redirectTo: "https://preview.example.com/auth/confirm",
    });
    expect(state).toEqual({ sent: true });
  });

  it("Supabase がエラーを返しても、登録の有無が分からないよう同じ表示にする", async () => {
    resetPasswordForEmail.mockResolvedValue({ data: {}, error: { message: "User not found" } });

    expect(await requestPasswordReset({}, form("other@example.com"))).toEqual({ sent: true });
  });

  it("アドレスが空なら送らない", async () => {
    const state = await requestPasswordReset({}, form("  "));

    expect(state.error).toBe("メールアドレスを入れてください");
    expect(resetPasswordForEmail).not.toHaveBeenCalled();
  });

  it("origin が分からなければ送らない", async () => {
    vi.mocked(headers).mockResolvedValue(new Headers() as never);

    const state = await requestPasswordReset({}, form("me@example.com"));

    expect(state.sent).toBeUndefined();
    expect(resetPasswordForEmail).not.toHaveBeenCalled();
  });
});
