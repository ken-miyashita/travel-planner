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
    vi.stubGlobal("URL", { createObjectURL: () => "blob:x", revokeObjectURL: () => {} });
    unlockAudio();
    await Promise.resolve();
    const player = createAudioElementPlayer(new Blob(["a"]));
    player.play({ onStart: () => {}, onEnd: () => {}, onError: () => {} });
    expect(FakeAudio.instances).toHaveLength(1);
    expect(FakeAudio.instances[0].src).toBe("blob:x");
    expect(FakeAudio.instances[0].play).toHaveBeenCalledTimes(2);
  });
});
