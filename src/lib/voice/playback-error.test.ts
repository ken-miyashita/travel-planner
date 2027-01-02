import { afterEach, expect, it, vi } from "vitest";
import { createAudioElementPlayer, createGoogleSpeaker } from "./google";

afterEach(() => vi.unstubAllGlobals());

it("ブラウザが再生を断ったら、理由を付けて知らせる", async () => {
  vi.stubGlobal("URL", { createObjectURL: () => "blob:x", revokeObjectURL: () => {} });
  vi.stubGlobal("navigator", { userAgent: "iPad", platform: "iPad", maxTouchPoints: 5 });
  vi.stubGlobal(
    "Audio",
    class {
      play = () => Promise.reject(Object.assign(new Error("denied"), { name: "NotAllowedError" }));
      pause() {}
    },
  );
  const onError = vi.fn();
  createGoogleSpeaker({ fetchAudio: async () => new Blob(["a"]), createPlayer: createAudioElementPlayer, onError }).speak("こんにちは。");
  await vi.waitFor(() => expect(onError).toHaveBeenCalledTimes(1));
  expect(onError.mock.calls[0][0].message).toBe("音声を鳴らせませんでした（NotAllowedError）");
});
