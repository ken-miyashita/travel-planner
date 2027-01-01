import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMicrophoneProbe } from "./microphone-probe";
import { getVoiceLog } from "./voice-log";

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("location", { hostname: "preview.vercel.app" });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);

function setup() {
  const before = getVoiceLog().length;
  const track = {
    muted: false,
    readyState: "live",
    stop: vi.fn(),
    getSettings: () => ({ echoCancellation: true }),
    onmute: null as (() => void) | null,
  };
  const level = { db: -20, periodicity: 0.9 };
  const open = vi.fn(async () => track as unknown as MediaStreamTrack);
  const close = vi.fn();
  const handlers = { onListeningChange: vi.fn(), onError: vi.fn() };
  const probe = createMicrophoneProbe(handlers, {
    open,
    createMeter: () => ({ read: () => ({ ...level }), state: () => "running", resume: vi.fn(), close }),
  });
  return { probe, track, level, open, close, handlers, log: () => getVoiceLog().slice(before).join("\n") };
}

describe("マイクを開いたままにする確認", () => {
  it("読み上げが始まっても終わっても、マイクを閉じず、開き直さない", async () => {
    const { probe, track, open } = setup();
    probe.start();
    await wait(0);
    for (let i = 0; i < 3; i++) {
      probe.setSpeaking(true);
      await wait(3000);
      probe.setSpeaking(false);
      await wait(3000);
    }
    expect(open).toHaveBeenCalledTimes(1);
    expect(track.stop).not.toHaveBeenCalled();
  });

  it("読み上げ中と待ちの音量を、分けて記録する", async () => {
    const { probe, level, log } = setup();
    probe.start();
    await wait(1000);
    probe.setSpeaking(true);
    level.db = -100;
    level.periodicity = 0;
    await wait(1000);
    probe.setSpeaking(false);
    expect(log()).toContain("マイク（待ち）: 最大-20dB 声100% 音なし0%");
    expect(log()).toContain("マイク（読み上げ中）: 最大-100dB 声0% 音なし100%");
  });

  it("ミュートされたら、記録して、聞き取り中の印を消す", async () => {
    const { probe, track, handlers, log } = setup();
    probe.start();
    await wait(0);
    expect(handlers.onListeningChange).toHaveBeenLastCalledWith(true);
    track.onmute?.();
    expect(handlers.onListeningChange).toHaveBeenLastCalledWith(false);
    expect(log()).toContain("ミュートされた");
  });

  it("開く前に止めたら、あとから開いたマイクも閉じる", async () => {
    const { probe, track, handlers } = setup();
    probe.start();
    probe.stop();
    await wait(0);
    expect(track.stop).toHaveBeenCalled();
    expect(handlers.onListeningChange).not.toHaveBeenCalled();
  });
});
