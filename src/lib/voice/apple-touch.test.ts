import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// iPad・iPhone だけの動き（Issue #149）

const IPAD = { userAgent: "Mozilla/5.0 (iPad; CPU OS 27_2 like Mac OS X) CriOS", platform: "iPad", maxTouchPoints: 5 };
const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => {
  vi.resetModules(); // 音声要素の「許された」印を、テストごとに戻す
  vi.useFakeTimers();
  vi.stubGlobal("navigator", IPAD);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("聞き取りのやり直し", () => {
  type Fake = { onstart: () => void; onend: () => void };
  let instances: Fake[];

  async function setup() {
    instances = [];
    class FakeRecognition {
      onstart = () => {};
      onend = () => {};
      start = vi.fn();
      abort = vi.fn();
      constructor() {
        instances.push(this);
      }
    }
    vi.stubGlobal("window", {
      SpeechRecognition: FakeRecognition,
      setTimeout: (fn: () => void, ms: number) => setTimeout(fn, ms),
      clearTimeout: (id: number) => clearTimeout(id),
      setInterval: (fn: () => void, ms: number) => setInterval(fn, ms),
      clearInterval: (id: number) => clearInterval(id),
    });
    const { createBrowserRecognizer } = await import("./browser");
    const handlers = { onInterim: vi.fn(), onFinal: vi.fn(), onListeningChange: vi.fn(), onError: vi.fn() };
    const recognizer = createBrowserRecognizer(handlers);
    recognizer.start();
    return recognizer;
  }

  it("読み上げのあとの聞き取りが 4 秒たっても始まらなければ、やり直す", async () => {
    const recognizer = await setup();
    instances[0].onstart();
    recognizer.setSpeaking(true);
    recognizer.setSpeaking(false);
    await wait(300);
    expect(instances).toHaveLength(2);
    await wait(3900);
    expect(instances).toHaveLength(2);
    await wait(400);
    expect(instances).toHaveLength(3);
  });

  it("始まっていれば、やり直さない", async () => {
    await setup();
    instances[0].onstart();
    await wait(60_000);
    expect(instances).toHaveLength(1);
  });

  it("初めての聞き取りは、マイクの許可を選ぶ時間を待つ", async () => {
    await setup();
    await wait(44_000);
    expect(instances).toHaveLength(1);
  });
});

describe("無音の再生", () => {
  let play: ReturnType<typeof vi.fn>;

  async function setup() {
    play = vi.fn(() => Promise.resolve());
    vi.stubGlobal(
      "Audio",
      class {
        src = "";
        play = play;
        pause = vi.fn();
      },
    );
    const google = await import("./google"); // 読み込みに本物の URL を使うので、替える前に読む
    vi.stubGlobal("URL", { createObjectURL: () => "blob:x", revokeObjectURL: () => {} });
    return google;
  }

  it("一度成功したら、画面を触っても繰り返さない", async () => {
    const { unlockAudio } = await setup();
    unlockAudio();
    await wait(0);
    unlockAudio();
    expect(play).toHaveBeenCalledTimes(1);
  });

  it("失敗したら、次に触ったときにもう一度試す", async () => {
    const { unlockAudio } = await setup();
    play.mockRejectedValueOnce(new Error("NotAllowedError"));
    unlockAudio();
    await wait(0);
    unlockAudio();
    expect(play).toHaveBeenCalledTimes(2);
  });

  it("読み上げの再生を断られたら、次に触ったときに許しを取り直す", async () => {
    const { unlockAudio, createAudioElementPlayer } = await setup();
    unlockAudio();
    await wait(0);
    play.mockRejectedValueOnce(new Error("NotAllowedError"));
    const onError = vi.fn();
    createAudioElementPlayer(new Blob(["a"])).play({ onStart: () => {}, onEnd: () => {}, onError });
    await wait(0);
    expect(onError).toHaveBeenCalledTimes(1);
    unlockAudio();
    expect(play).toHaveBeenCalledTimes(3);
  });
});
