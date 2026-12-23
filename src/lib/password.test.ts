import { describe, expect, it } from "vitest";
import { isRecentRecoverySession, RECOVERY_WINDOW_SECONDS, validateNewPassword } from "./password";

describe("validateNewPassword", () => {
  it("8 文字以上で、確認用と同じなら null", () => {
    expect(validateNewPassword("abcd1234", "abcd1234")).toBeNull();
  });

  it("8 文字より短ければ、文字数のエラー", () => {
    expect(validateNewPassword("abc123", "abc123")).toBe("パスワードは 8 文字以上にしてください");
  });

  it("確認用と違えば、一致しないエラー", () => {
    expect(validateNewPassword("abcd1234", "abcd12345")).toBe("確認用のパスワードが一致しません");
  });
});

describe("isRecentRecoverySession", () => {
  const now = 1_800_000_000;

  it("メールのリンク（otp）で少し前に作ったセッションなら true", () => {
    expect(isRecentRecoverySession([{ method: "otp", timestamp: now - 60 }], now)).toBe(true);
  });

  it("recovery と書かれていても true", () => {
    expect(isRecentRecoverySession([{ method: "recovery", timestamp: now - 60 }], now)).toBe(true);
  });

  it("パスワードでログインしたセッションなら false", () => {
    expect(isRecentRecoverySession([{ method: "password", timestamp: now - 60 }], now)).toBe(false);
  });

  it("リンクを開いてから時間がたちすぎていれば false", () => {
    const old = now - RECOVERY_WINDOW_SECONDS - 1;
    expect(isRecentRecoverySession([{ method: "otp", timestamp: old }], now)).toBe(false);
  });

  it("時刻のない形（文字列だけ）や、amr がなければ false", () => {
    expect(isRecentRecoverySession(["otp"], now)).toBe(false);
    expect(isRecentRecoverySession(undefined, now)).toBe(false);
  });
});
