import { beforeEach, describe, expect, it, vi } from "vitest";
import { transcribeSpeech } from "./stt";

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockReset();
  vi.stubEnv("GOOGLE_MAPS_SERVER_API_KEY", "test-key");
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("transcribeSpeech", () => {
  it("日本語の録音として送り、分かれた結果をつないで返す", async () => {
    fetchMock.mockResolvedValue(
      Response.json({ results: [{ alternatives: [{ transcript: "金沢と" }] }, { alternatives: [{ transcript: "白川郷。" }] }] }),
    );
    expect(await transcribeSpeech(new Uint8Array([1, 2]))).toBe("金沢と白川郷。");
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).not.toContain("test-key");
    expect((init?.headers as Record<string, string>)["X-Goog-Api-Key"]).toBe("test-key");
    const body = JSON.parse(String(init?.body));
    expect(body.config).toMatchObject({ encoding: "LINEAR16", sampleRateHertz: 16000, languageCode: "ja-JP" });
    expect(body.audio.content).toBe("AQI=");
  });

  it("言葉がなければ空文字、失敗したら null", async () => {
    fetchMock.mockResolvedValueOnce(Response.json({}));
    expect(await transcribeSpeech(new Uint8Array([1, 2]))).toBe("");
    fetchMock.mockResolvedValueOnce(new Response("", { status: 403 }));
    expect(await transcribeSpeech(new Uint8Array([1, 2]))).toBeNull();
    fetchMock.mockRejectedValueOnce(new Error("network"));
    expect(await transcribeSpeech(new Uint8Array([1, 2]))).toBeNull();
  });

  it("キーがなければ Google を呼ばない", async () => {
    vi.stubEnv("GOOGLE_MAPS_SERVER_API_KEY", "");
    expect(await transcribeSpeech(new Uint8Array([1, 2]))).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
