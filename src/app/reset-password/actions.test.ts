import { redirect } from "next/navigation";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { requireUser } from "@/lib/auth";
import { resetPassword } from "./actions";

vi.mock("next/navigation", () => ({
  redirect: vi.fn(() => {
    throw new Error("NEXT_REDIRECT");
  }),
}));
vi.mock("@/lib/auth", () => ({ requireUser: vi.fn() }));

const getClaims = vi.fn();
const updateUser = vi.fn();
const signOut = vi.fn();
const now = () => Math.floor(Date.now() / 1000);

function form(password: string, confirm = password) {
  const data = new FormData();
  data.set("password", password);
  data.set("confirm", confirm);
  return data;
}

function claimsWith(method: string, ageSeconds = 60) {
  return { data: { claims: { amr: [{ method, timestamp: now() - ageSeconds }] } }, error: null };
}

beforeEach(() => {
  vi.mocked(requireUser).mockResolvedValue({
    supabase: { auth: { getClaims, updateUser, signOut } },
    user: { id: "user-1" },
  } as never);
  getClaims.mockReset().mockResolvedValue(claimsWith("otp"));
  updateUser.mockReset().mockResolvedValue({ data: {}, error: null });
  signOut.mockReset().mockResolvedValue({ error: null });
});

describe("resetPassword", () => {
  it("メールのリンクから入ったばかりなら、パスワードを変え、全部の端末からログアウトさせてログイン画面に送る", async () => {
    await expect(resetPassword({}, form("newpass123"))).rejects.toThrow("NEXT_REDIRECT");

    expect(updateUser).toHaveBeenCalledWith({ password: "newpass123" });
    expect(signOut).toHaveBeenCalledWith({ scope: "global" });
    expect(updateUser.mock.invocationCallOrder[0]).toBeLessThan(signOut.mock.invocationCallOrder[0]);
    expect(redirect).toHaveBeenCalledWith("/login?reset=1");
  });

  it("パスワードを変えられなかったときは、セッションを消さない", async () => {
    updateUser.mockResolvedValue({ data: {}, error: { code: "unexpected_failure", message: "x" } });

    await resetPassword({}, form("newpass123"));

    expect(signOut).not.toHaveBeenCalled();
  });

  it("パスワードでログインしたセッションでは変えない", async () => {
    getClaims.mockResolvedValue(claimsWith("password"));

    const state = await resetPassword({}, form("newpass123"));

    expect(state.error).toContain("リンクの期限が切れています");
    expect(updateUser).not.toHaveBeenCalled();
  });

  it("リンクを開いてから時間がたちすぎていれば変えない", async () => {
    getClaims.mockResolvedValue(claimsWith("otp", 2 * 60 * 60));

    await resetPassword({}, form("newpass123"));

    expect(updateUser).not.toHaveBeenCalled();
  });

  it("確認用と違えば変えない", async () => {
    const state = await resetPassword({}, form("newpass123", "newpass124"));

    expect(state.error).toBe("確認用のパスワードが一致しません");
    expect(updateUser).not.toHaveBeenCalled();
  });

  it("今と同じパスワードなら、そう伝える", async () => {
    updateUser.mockResolvedValue({ data: {}, error: { code: "same_password", message: "same" } });

    const state = await resetPassword({}, form("newpass123"));

    expect(state.error).toBe("今と同じパスワードは使えません");
  });
});
