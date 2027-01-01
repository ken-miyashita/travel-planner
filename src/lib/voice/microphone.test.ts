import { describe, expect, it, vi } from "vitest";
import { canPassTrack, echoCancelledMicrophone, NoEchoCancellationError } from "./microphone";

const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko)";

describe("canPassTrack", () => {
  const can = (userAgent: string, maxTouchPoints = 0) => canPassTrack({ userAgent, maxTouchPoints });

  it("パソコンの Chrome 135 以降だけ、トラックを渡せる", () => {
    expect(can(`${MAC} Chrome/159.0.0.0 Safari/537.36`)).toBe(true);
    expect(can(`${MAC} Chrome/135.0.0.0 Safari/537.36`)).toBe(true);
    expect(can(`${MAC} Chrome/134.0.0.0 Safari/537.36`)).toBe(false);
  });

  it("タッチ画面の Windows の Chrome にも渡せる", () => {
    expect(can("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/159.0.0.0 Safari/537.36", 10)).toBe(true);
  });

  it("スマホ・Safari・Edge には渡さない", () => {
    expect(can("Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 Chrome/159.0.0.0 Mobile Safari/537.36", 5)).toBe(false);
    expect(can("Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/159.0.0.0 Safari/537.36", 5)).toBe(false); // Android の「PC 版サイト」
    expect(can("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) CriOS/159.0.0.0 Mobile/15E148 Safari/604.1", 5)).toBe(false);
    expect(can(`${MAC} Version/18.0 Safari/605.1.15`)).toBe(false);
    expect(can(`${MAC} Chrome/159.0.0.0 Safari/537.36 Edg/159.0.0.0`)).toBe(false);
  });
});

describe("echoCancelledMicrophone", () => {
  function stubMicrophone(echoCancellation: boolean) {
    const track = { stop: vi.fn(), getSettings: () => ({ echoCancellation }) };
    const getUserMedia = vi.fn(async () => ({ getAudioTracks: () => [track] }));
    vi.stubGlobal("navigator", { mediaDevices: { getUserMedia } });
    return { track, getUserMedia };
  }

  it("エコーキャンセルをかけて開く", async () => {
    const { track, getUserMedia } = stubMicrophone(true);
    expect(await echoCancelledMicrophone.open()).toBe(track);
    expect(getUserMedia).toHaveBeenCalledWith({ audio: expect.objectContaining({ echoCancellation: true }) });
  });

  it("エコーキャンセルが効かなければ、閉じて知らせる", async () => {
    const { track } = stubMicrophone(false);
    await expect(echoCancelledMicrophone.open()).rejects.toBeInstanceOf(NoEchoCancellationError);
    expect(track.stop).toHaveBeenCalled();
  });
});
