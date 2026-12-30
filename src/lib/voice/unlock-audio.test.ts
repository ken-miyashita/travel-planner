import { afterEach, describe, expect, it, vi } from "vitest";
import { createAudioElementPlayer, unlockAudio } from "./google";

class FakeAudio {
  static instances: FakeAudio[] = [];
  src = "";
  onplaying: (() => void) | null = null;
  onended: (() => void) | null = null;
  onerror: (() => void) | null = null;
  play = vi.fn(() => Promise.resolve());
  pause = vi.fn();
  constructor() {
    FakeAudio.instances.push(this);
  }
}

afterEach(() => vi.unstubAllGlobals());

describe("unlockAudio", () => {
  it("Audio がない環境では何もしない", () => {
    expect(() => unlockAudio()).not.toThrow();
  });

  it("鳴らす部品は、画面を触って許された同じ音声要素を使い回す", async () => {
    vi.stubGlobal("Audio", FakeAudio);
    vi.stubGlobal("navigator", { userAgent: "Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) CriOS", platform: "iPad", maxTouchPoints: 5 });
    vi.stubGlobal("URL", { createObjectURL: () => "blob:x", revokeObjectURL: () => {} });
    unlockAudio();
    await Promise.resolve();
    const player = createAudioElementPlayer(new Blob(["a"]));
    player.play({ onStart: () => {}, onEnd: () => {}, onError: () => {} });
    expect(FakeAudio.instances).toHaveLength(1);
    expect(FakeAudio.instances[0].src).toBe("blob:x");
    expect(FakeAudio.instances[0].play).toHaveBeenCalledTimes(2);
  });

  it("パソコンの Chrome では、文ごとに新しい音声要素で鳴らす", () => {
    FakeAudio.instances = [];
    vi.stubGlobal("Audio", FakeAudio);
    vi.stubGlobal("navigator", { userAgent: "Mozilla/5.0 (Macintosh) Chrome/130", platform: "MacIntel", maxTouchPoints: 0 });
    vi.stubGlobal("URL", { createObjectURL: () => "blob:x", revokeObjectURL: () => {} });
    unlockAudio();
    expect(FakeAudio.instances).toHaveLength(0);
    for (let i = 0; i < 2; i++) {
      createAudioElementPlayer(new Blob(["a"])).play({ onStart: () => {}, onEnd: () => {}, onError: () => {} });
    }
    expect(FakeAudio.instances).toHaveLength(2);
  });
});
