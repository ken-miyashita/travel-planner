import { afterEach, describe, expect, it, vi } from "vitest";
import { recognitionMethod } from "./recognizer";

afterEach(() => vi.unstubAllGlobals());

const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko)";

describe("recognitionMethod", () => {
  it.each([
    ["iPad の Chrome", "Mozilla/5.0 (iPad; CPU OS 27_2 like Mac OS X) AppleWebKit/605.1.15 CriOS/140.0 Mobile/15E148", "iPad", 5],
    ["Mac と名乗る iPad", `${MAC} Version/27.0 Safari/605.1.15`, "MacIntel", 5],
    ["iPhone の Safari", "Mozilla/5.0 (iPhone; CPU iPhone OS 27_2 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148", "iPhone", 5],
  ])("%s は、クラウド", (_, userAgent, platform, maxTouchPoints) => {
    vi.stubGlobal("navigator", { userAgent, platform, maxTouchPoints });
    expect(recognitionMethod()).toBe("cloud");
  });

  it.each([
    ["Android の Chrome", "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36", "Linux armv81", 5],
    ["Android の「PC 版サイト」", "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36", "Linux armv81", 5],
    ["Mac の Chrome", `${MAC} Chrome/140.0.0.0 Safari/537.36`, "MacIntel", 0],
    ["Mac の Safari", `${MAC} Version/27.0 Safari/605.1.15`, "MacIntel", 0],
    ["Windows の Chrome（タッチ画面）", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36", "Win32", 10],
  ])("%s は、ブラウザの音声認識のまま", (_, userAgent, platform, maxTouchPoints) => {
    vi.stubGlobal("navigator", { userAgent, platform, maxTouchPoints });
    expect(recognitionMethod()).toBe("browser");
  });
});
