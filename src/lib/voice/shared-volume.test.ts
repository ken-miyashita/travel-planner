import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createAudioElementPlayer, createGoogleSpeaker } from "./google";

// iPad・iPhone は 1 つの音声要素を使い回すので、下げた音量が次の読み上げに残らないことを確かめる
const el = {
  src: "",
  volume: 1,
  onplaying: null as (() => void) | null,
  onended: null as (() => void) | null,
  onerror: null as (() => void) | null,
  play: vi.fn(() => Promise.resolve()),
  pause: vi.fn(),
};

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

function createSpeaker() {
  return createGoogleSpeaker({ fetchAudio: async () => new Blob(["a"]), createPlayer: createAudioElementPlayer });
}

beforeEach(() => {
  el.volume = 1;
  vi.stubGlobal(
    "Audio",
    function () {
      return el;
    },
  );
  vi.stubGlobal("navigator", { userAgent: "Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) CriOS", platform: "iPad", maxTouchPoints: 5 });
  vi.stubGlobal("URL", { createObjectURL: () => "blob:x", revokeObjectURL: () => {} });
});

afterEach(() => vi.unstubAllGlobals());

describe("iPad・iPhone の読み上げの音量", () => {
  it("音量を下げたまま止めても、次の読み上げは元の音量で鳴らす", async () => {
    const speaker = createSpeaker();
    speaker.speak("一つ目。");
    await flush();
    speaker.setDucked(true);
    expect(el.volume).toBe(0.2);
    speaker.cancel();

    speaker.speak("二つ目。");
    await flush();
    expect(el.volume).toBe(1);
  });

  it("文と文の間で静かになっても、次の文は元の音量で鳴らす", async () => {
    const speaker = createSpeaker();
    speaker.speak("一つ目。");
    speaker.speak("二つ目。");
    await flush();
    speaker.setDucked(true);
    el.onended?.();
    speaker.setDucked(false); // 次の文の部品は、まだできていない
    await flush();
    expect(el.volume).toBe(1);
  });

  it("下げている間は、次の文も小さく鳴らす", async () => {
    const speaker = createSpeaker();
    speaker.speak("一つ目。");
    speaker.speak("二つ目。");
    await flush();
    speaker.setDucked(true);
    el.onended?.();
    await flush();
    expect(el.volume).toBe(0.2);
  });
});
