import { beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_TTS_TEXT_LENGTH, TTS_VOICE, parseTtsRequest, synthesizeSpeech } from "./tts";

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockReset();
  vi.stubEnv("GOOGLE_MAPS_SERVER_API_KEY", "test-key");
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("parseTtsRequest", () => {
  it("前後の空白を除いた文を返す", () => {
    expect(parseTtsRequest({ text: "  清水寺は眺めがよいです。 " })).toBe("清水寺は眺めがよいです。");
  });

  it.each([
    ["中身がない", null],
    ["文字列でない", { text: 1 }],
    ["空", { text: "   " }],
    ["長すぎる", { text: "あ".repeat(MAX_TTS_TEXT_LENGTH + 1) }],
  ])("%s なら null", (_, body) => {
    expect(parseTtsRequest(body)).toBeNull();
  });

  it("上限ちょうどの長さは受け付ける", () => {
    expect(parseTtsRequest({ text: "あ".repeat(MAX_TTS_TEXT_LENGTH) })).toHaveLength(MAX_TTS_TEXT_LENGTH);
  });
});

describe("synthesizeSpeech", () => {
  it("キーがなければ Google を呼ばずに null", async () => {
    vi.stubEnv("GOOGLE_MAPS_SERVER_API_KEY", "");

    expect(await synthesizeSpeech("こんにちは。")).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("日本語の Chirp 3: HD の声で MP3 を頼み、中身を返す", async () => {
    fetchMock.mockResolvedValue(Response.json({ audioContent: Buffer.from([1, 2, 3]).toString("base64") }));

    const audio = await synthesizeSpeech("こんにちは。");

    expect(audio && [...audio]).toEqual([1, 2, 3]);
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toBe("https://texttospeech.googleapis.com/v1/text:synthesize");
    // キーは URL ではなくヘッダーで送る（URL はログに残りやすいため）
    expect(String(url)).not.toContain("test-key");
    expect((init?.headers as Record<string, string>)["X-Goog-Api-Key"]).toBe("test-key");
    expect(JSON.parse(String(init?.body))).toEqual({
      input: { text: "こんにちは。" },
      voice: { languageCode: "ja-JP", name: TTS_VOICE },
      audioConfig: { audioEncoding: "MP3", speakingRate: 1.1 },
    });
  });

  it("Google が失敗したら null", async () => {
    fetchMock.mockResolvedValue(new Response("forbidden", { status: 403 }));

    expect(await synthesizeSpeech("こんにちは。")).toBeNull();
  });

  it("つながらなければ null", async () => {
    fetchMock.mockRejectedValue(new Error("network"));

    expect(await synthesizeSpeech("こんにちは。")).toBeNull();
  });
});
