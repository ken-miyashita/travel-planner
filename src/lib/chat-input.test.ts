import { describe, expect, it } from "vitest";
import { chatInputAction } from "./chat-input";

describe("chatInputAction", () => {
  it("返答を作っている間は、文字を書いていても止める", () => {
    expect(chatInputAction({ replying: true, speaking: false, input: "" })).toBe("stop");
    expect(chatInputAction({ replying: true, speaking: true, input: "次は" })).toBe("stop");
  });

  it("返答ができたあとも、読み上げが終わるまでは止める", () => {
    expect(chatInputAction({ replying: false, speaking: true, input: "" })).toBe("stop");
    expect(chatInputAction({ replying: false, speaking: true, input: " \n" })).toBe("stop");
  });

  it("読み上げ中に文字を書いたら、送れる", () => {
    expect(chatInputAction({ replying: false, speaking: true, input: "次は" })).toBe("send");
  });

  it("何もしていなければ、送る", () => {
    expect(chatInputAction({ replying: false, speaking: false, input: "" })).toBe("send");
  });
});
