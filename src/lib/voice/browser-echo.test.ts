import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createBrowserRecognizer } from "./browser";
import { NoEchoCancellationError } from "./microphone";

// 読み上げの声を拾わないための動き。トラックを渡せる環境と、渡せない環境（読み上げ中は聞き取りを止める）

type Result = { isFinal: boolean; 0: { transcript: string } };
type Fake = {
  onstart: () => void;
  onend: () => void;
  onerror: (e: { error: string }) => void;
  onresult: (e: { resultIndex: number; results: Result[] }) => void;
  start: ReturnType<typeof vi.fn>;
  abort: ReturnType<typeof vi.fn>;
};
type FakeTrack = { readyState: string; stop: ReturnType<typeof vi.fn>; onended: (() => void) | null };

let instances: Fake[];
let startError: Error | null;

beforeEach(() => {
  vi.useFakeTimers();
  instances = [];
  startError = null;
  class FakeRecognition {
    onstart = () => {};
    onend = () => {};
    onerror = () => {};
    onresult = () => {};
    start = vi.fn(() => {
      if (startError) throw startError;
    });
    abort = vi.fn(() => this.onend());
    constructor() {
      instances.push(this as unknown as Fake);
    }
  }
  vi.stubGlobal("window", {
    SpeechRecognition: FakeRecognition,
    setTimeout: (fn: () => void, ms: number) => setTimeout(fn, ms),
    clearTimeout: (id: number) => clearTimeout(id),
    setInterval: (fn: () => void, ms: number) => setInterval(fn, ms),
    clearInterval: (id: number) => clearInterval(id),
  });
});

afterEach(() => {
  vi.useRealTimers();
});

function newTrack(): FakeTrack {
  const t: FakeTrack = {
    readyState: "live",
    onended: null,
    stop: vi.fn(() => {
      t.readyState = "ended";
    }),
  };
  return t;
}

function setup(supported = true) {
  const handlers = { onInterim: vi.fn(), onFinal: vi.fn(), onListeningChange: vi.fn(), onVoice: vi.fn(), onError: vi.fn() };
  const tracks: FakeTrack[] = [];
  const open = vi.fn(async () => {
    const t = newTrack();
    tracks.push(t);
    return t as unknown as MediaStreamTrack;
  });
  const level = { db: -70, periodicity: 0.9, close: vi.fn() };
  const meter = vi.fn(() => ({ read: () => ({ db: level.db, periodicity: level.periodicity }), close: level.close }));
  const recognizer = createBrowserRecognizer(handlers, { supported: () => supported, open, meter });
  return { handlers, tracks, open, meter, recognizer, level };
}

const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);
const hear = (r: Fake, text: string, isFinal: boolean) => r.onresult({ resultIndex: 0, results: [{ isFinal, 0: { transcript: text } }] });
const domError = (name: string) => Object.assign(new Error(name), { name });

describe("トラックを渡せる環境", () => {
  it("開いたマイクのトラックを渡し、聞き直すときも同じトラックを使う", async () => {
    const { recognizer, open, tracks } = setup();
    recognizer.start();
    await wait(0);
    expect(instances[0].start).toHaveBeenCalledWith(tracks[0]);

    instances[0].onstart();
    await wait(8000);
    instances[0].onerror({ error: "no-speech" });
    instances[0].onend();
    await wait(300);
    expect(instances[1].start).toHaveBeenCalledWith(tracks[0]);
    expect(open).toHaveBeenCalledTimes(1);
  });

  it("読み上げ中も聞き続ける", async () => {
    const { recognizer, handlers } = setup();
    recognizer.start();
    await wait(0);
    recognizer.setSpeaking(true);
    expect(instances[0].abort).not.toHaveBeenCalled();
    hear(instances[0], "止めて", true);
    expect(handlers.onFinal).toHaveBeenCalledWith("止めて");
  });

  it("止めると、マイクも閉じて、聞き直さない", async () => {
    const { recognizer, tracks } = setup();
    recognizer.start();
    await wait(0);
    recognizer.stop();
    expect(tracks[0].stop).toHaveBeenCalled();
    await wait(10_000);
    expect(instances).toHaveLength(1);
  });

  it("マイクの許可を待つ間に止めたら、開いたマイクをすぐ閉じる", async () => {
    const { recognizer, tracks } = setup();
    recognizer.start();
    recognizer.stop();
    await wait(0);
    expect(tracks[0].stop).toHaveBeenCalled();
    expect(instances).toHaveLength(0);
  });

  it("許可を待つ間に止めて、また始めても、開いておくマイクは 1 つだけ", async () => {
    const { recognizer, tracks } = setup();
    recognizer.start();
    recognizer.stop();
    recognizer.start();
    await wait(0);
    expect(tracks.map((t) => t.readyState)).toEqual(["ended", "live"]);
    expect(instances).toHaveLength(1);
    expect(instances[0].start).toHaveBeenCalledWith(tracks[1]);
  });

  it("マイクを許可しなければ、知らせて止まる。引数なしでは試さない", async () => {
    const { recognizer, open, handlers } = setup();
    open.mockRejectedValue(domError("NotAllowedError"));
    recognizer.start();
    await wait(10_000);
    expect(handlers.onError).toHaveBeenCalledTimes(1);
    expect(handlers.onError.mock.calls[0][0]).toContain("マイクを許可してください");
    expect(instances).toHaveLength(0);
  });

  it("マイクが見つからなければ、何度か試してから知らせる", async () => {
    const { recognizer, open, handlers } = setup();
    open.mockRejectedValue(domError("NotFoundError"));
    recognizer.start();
    await wait(300);
    expect(handlers.onError).not.toHaveBeenCalled();
    await wait(10_000);
    expect(open).toHaveBeenCalledTimes(6);
    expect(handlers.onError).toHaveBeenCalledExactlyOnceWith("マイクが見つかりません");
  });

  it("イヤホンを抜くなどしてトラックが終わったら、マイクを開き直す", async () => {
    const { recognizer, tracks } = setup();
    recognizer.start();
    await wait(0);
    instances[0].onstart();
    tracks[0].readyState = "ended";
    tracks[0].onended?.();
    await wait(300);
    expect(tracks).toHaveLength(2);
    expect(instances[1].start).toHaveBeenCalledWith(tracks[1]);
  });
});

describe("読み上げ中の、人の声の検知", () => {
  const voices = (handlers: { onVoice: ReturnType<typeof vi.fn> }) => handlers.onVoice.mock.calls.map(([a]) => a);

  it("読み上げ中に人の声がしたら、文字が届かなくても知らせる", async () => {
    const { recognizer, handlers, level } = setup();
    recognizer.start();
    await wait(0);
    recognizer.setSpeaking(true);
    await wait(500);
    expect(voices(handlers)).toEqual([]);
    level.db = -20;
    await wait(50);
    expect(voices(handlers)).toEqual(["start"]);
    await wait(100);
    expect(voices(handlers)).toEqual(["start", "voice"]);
    level.db = -70;
    await wait(500);
    expect(voices(handlers)).toEqual(["start", "voice", "end"]);
  });

  it("読み上げていないときは、声がしても知らせない", async () => {
    const { recognizer, handlers, level } = setup();
    recognizer.start();
    await wait(0);
    level.db = -20;
    await wait(1000);
    expect(voices(handlers)).toEqual([]);
  });

  it("声の途中で読み上げが終わるか、マイクを止めたら、静かになったと知らせる（下げた音量を戻すため）", async () => {
    const { recognizer, handlers, level } = setup();
    recognizer.start();
    await wait(0);
    level.db = -20;
    level.periodicity = 0.1;
    recognizer.setSpeaking(true);
    await wait(100);
    recognizer.setSpeaking(false);
    expect(voices(handlers)).toEqual(["start", "end"]);
    recognizer.setSpeaking(true);
    await wait(100);
    recognizer.stop();
    expect(voices(handlers)).toEqual(["start", "end", "start", "end"]);
    expect(level.close).toHaveBeenCalled();
    await wait(1000);
    expect(handlers.onVoice).toHaveBeenCalledTimes(4);
  });

  it("大きさを測れなくても、聞き取りは始める", async () => {
    const { recognizer, meter } = setup();
    meter.mockImplementation(() => {
      throw new TypeError("no meter");
    });
    recognizer.start();
    await wait(0);
    expect(instances).toHaveLength(1);
  });

  it("読み上げ中にマイクをオンにしたら、開いてから探し始める", async () => {
    const { recognizer, handlers, level } = setup();
    level.db = -20;
    level.periodicity = 0.1;
    recognizer.setSpeaking(true);
    recognizer.start();
    await wait(100);
    expect(voices(handlers)).toEqual(["start"]);
  });
});

describe("トラックを渡すのをやめる条件", () => {
  // 引数なしで聞き始め、読み上げ中は止めること
  async function expectFallback(recognizer: { setSpeaking: (on: boolean) => void }, tracks: FakeTrack[]) {
    const last = instances.at(-1)!;
    expect(last.start).toHaveBeenCalledWith();
    expect(tracks.every((t) => t.readyState === "ended")).toBe(true);
    recognizer.setSpeaking(true);
    expect(last.abort).toHaveBeenCalled();
  }

  it("エコーキャンセルが効かない", async () => {
    const { recognizer, open, tracks } = setup();
    open.mockRejectedValue(new NoEchoCancellationError());
    recognizer.start();
    await wait(0);
    await expectFallback(recognizer, tracks);
  });

  it("始まってすぐ終わることが 3 回続いた", async () => {
    const { recognizer, tracks } = setup();
    recognizer.start();
    await wait(0);
    for (let i = 0; i < 3; i++) {
      expect(instances[i].start).toHaveBeenCalledWith(tracks[0]);
      instances[i].onstart();
      instances[i].onend();
      await wait(250);
    }
    await expectFallback(recognizer, tracks);
  });

  it("start() が失敗し続けた", async () => {
    const { recognizer, tracks } = setup();
    startError = new TypeError("bad track");
    recognizer.start();
    await wait(600);
    expect(instances).toHaveLength(3);
    startError = null;
    await wait(250);
    await expectFallback(recognizer, tracks);
  });

  it("始まらないままのことが続いた", async () => {
    const { recognizer, tracks } = setup();
    recognizer.start();
    await wait(3 * 5250);
    expect(instances).toHaveLength(4);
    await expectFallback(recognizer, tracks);
  });

  it("続けて聞けた回があれば、数え直す。通信の失敗も数えない", async () => {
    const { recognizer, tracks } = setup();
    recognizer.start();
    await wait(0);
    const end = async (ms: number, error?: string) => {
      const r = instances.at(-1)!;
      r.onstart();
      await wait(ms);
      if (error) r.onerror({ error });
      r.onend();
      await wait(250);
    };
    await end(0);
    await end(0);
    await end(2000, "no-speech");
    await end(0);
    await end(0);
    for (let i = 0; i < 4; i++) await end(0, "network");
    expect(instances.at(-1)!.start).toHaveBeenCalledWith(tracks[0]);
  });
});

describe("トラックを渡せない環境", () => {
  it("マイクは開かず、引数なしで始める", () => {
    const { recognizer, open } = setup(false);
    recognizer.start();
    expect(instances[0].start).toHaveBeenCalledWith();
    expect(open).not.toHaveBeenCalled();
  });

  it("読み上げ中は聞き取りを止め、読み終えるか読み上げを止めると、再開する", async () => {
    const { recognizer } = setup(false);
    recognizer.start();
    recognizer.setSpeaking(true);
    expect(instances[0].abort).toHaveBeenCalled();
    await wait(30_000);
    expect(instances).toHaveLength(1);

    recognizer.setSpeaking(false);
    await wait(300);
    expect(instances).toHaveLength(2);
  });

  it("止めたあとに届いた文字は、AI の声かもしれないので使わない", () => {
    const { recognizer, handlers } = setup(false);
    recognizer.start();
    instances[0].abort.mockImplementation(() => {}); // 終わりの知らせが遅れる
    recognizer.setSpeaking(true);
    hear(instances[0], "金沢と白川郷を", true);
    expect(handlers.onFinal).not.toHaveBeenCalled();
  });

  it("止めたときに終わりの知らせが来なくても、読み終えたら聞き直す", async () => {
    const { recognizer } = setup(false);
    recognizer.start();
    instances[0].abort.mockImplementation(() => {}); // 終わりの知らせが来ない
    recognizer.setSpeaking(true);
    recognizer.setSpeaking(false);
    await wait(300);
    expect(instances).toHaveLength(2);
  });

  it("始まらないまま長くたったら、認識を捨てて聞き直す", async () => {
    const { recognizer } = setup(false);
    recognizer.start();
    await wait(44_000);
    expect(instances).toHaveLength(1);
    await wait(2_000);
    expect(instances.length).toBeGreaterThanOrEqual(2);
  });

  it("読み上げ中に始めたら、読み終えるまで待つ", async () => {
    const { recognizer } = setup(false);
    recognizer.setSpeaking(true);
    recognizer.start();
    await wait(1000);
    expect(instances).toHaveLength(0);
    recognizer.setSpeaking(false);
    await wait(300);
    expect(instances).toHaveLength(1);
  });

  it("マイクをオフにしたあとで読み終えても、再開しない", async () => {
    const { recognizer } = setup(false);
    recognizer.start();
    recognizer.setSpeaking(true);
    recognizer.stop();
    recognizer.setSpeaking(false);
    await wait(1000);
    expect(instances).toHaveLength(1);
  });
});

describe("途中の文字", () => {
  it("確定しないまま認識が終わったら、消えたことを知らせる", () => {
    const { recognizer, handlers } = setup(false);
    recognizer.start();
    hear(instances[0], "えっと", false);
    instances[0].onend();
    expect(handlers.onInterim.mock.calls).toEqual([["えっと"], [""]]);
  });
});
