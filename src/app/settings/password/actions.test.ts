import { redirect } from "next/navigation";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { requireUser } from "@/lib/auth";
import { changePassword } from "./actions";

vi.mock("next/navigation", () => ({
  redirect: vi.fn(() => {
    throw new Error("NEXT_REDIRECT");
  }),
}));
vi.mock("@/lib/auth", () => ({ requireUser: vi.fn() }));

const signInWithPassword = vi.fn();
const updateUser = vi.fn();

function form(current: string, password: string, confirm = password) {
  const data = new FormData();
  data.set("current", current);
  data.set("password", password);
  data.set("confirm", confirm);
  return data;
}

beforeEach(() => {
  vi.mocked(requireUser).mockResolvedValue({
    supabase: { auth: { signInWithPassword, updateUser } },
    user: { id: "user-1", email: "me@example.com" },
  } as never);
  signInWithPassword.mockReset().mockResolvedValue({ data: {}, error: null });
  updateUser.mockReset().mockResolvedValue({ data: {}, error: null });
});

describe("changePassword", () => {
  it("今のパスワードが合っていれば、新しいパスワードに変える", async () => {
    await expect(changePassword({}, form("oldpass123", "newpass123"))).rejects.toThrow("NEXT_REDIRECT");

    expect(signInWithPassword).toHaveBeenCalledWith({ email: "me@example.com", password: "oldpass123" });
    expect(updateUser).toHaveBeenCalledWith({ password: "newpass123" });
    expect(redirect).toHaveBeenCalledWith("/settings/password?changed=1");
  });

  it("今のパスワードが違えば変えない", async () => {
    signInWithPassword.mockResolvedValue({ data: {}, error: { message: "Invalid login credentials" } });

    const state = await changePassword({}, form("wrongpass", "newpass123"));

    expect(state.error).toBe("今のパスワードが違います");
    expect(updateUser).not.toHaveBeenCalled();
  });

  it("今のパスワードが空なら、確かめもしない", async () => {
    const state = await changePassword({}, form("", "newpass123"));

    expect(state.error).toBe("今のパスワードを入れてください");
    expect(signInWithPassword).not.toHaveBeenCalled();
  });

  it("新しいパスワードが短ければ、今のパスワードを確かめる前に止める", async () => {
    const state = await changePassword({}, form("oldpass123", "short"));

    expect(state.error).toBe("パスワードは 8 文字以上にしてください");
    expect(signInWithPassword).not.toHaveBeenCalled();
  });

  it("弱いパスワードだと Supabase に言われたら、そう伝える", async () => {
    updateUser.mockResolvedValue({ data: {}, error: { code: "weak_password", message: "weak" } });

    const state = await changePassword({}, form("oldpass123", "password1"));

    expect(state.error).toContain("弱すぎます");
  });
});
