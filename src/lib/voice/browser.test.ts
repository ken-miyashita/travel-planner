import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createBrowserRecognizer } from "./browser";

type Fake = {
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  onstart: (() => void) | null;
  onresult: unknown;
  start: () => void;
  stop: () => void;
  abort: () => void;
};

describe("createBrowserRecognizer", () => {
  let instances: Fake[];

  beforeEach(() => {
    vi.useFakeTimers();
    instances = [];
    class FakeRecognition {
      onerror = null;
      onend = null;
      onstart = null;
      onresult = null;
      start = vi.fn();
      stop = vi.fn();
      abort = vi.fn();
      constructor() {
        instances.push(this as unknown as Fake);
      }
    }
    vi.stubGlobal("window", {
      SpeechRecognition: FakeRecognition,
      setTimeout: (fn: () => void, ms: number) => setTimeout(fn, ms),
      clearTimeout: (id: number) => clearTimeout(id),
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  function handlers() {
    return {
      onInterim: vi.fn(),
      onFinal: vi.fn(),
      onListeningChange: vi.fn(),
      onError: vi.fn(),
    };
  }

  function fail(i: number, error: string) {
    instances[i].onerror?.({ error });
    instances[i].onend?.();
  }

  it("audio-capture は、一時的なら知らせずに聞き直す", () => {
    const h = handlers();
    const r = createBrowserRecognizer(h);
    r.start();
    fail(0, "audio-capture");
    vi.advanceTimersByTime(300);
    expect(instances).toHaveLength(2);
    expect(h.onError).not.toHaveBeenCalled();
  });

  it("audio-capture が続くときは、何度か聞き直してから知らせて止まる", () => {
    const h = handlers();
    const r = createBrowserRecognizer(h);
    r.start();
    for (let i = 0; i < 6; i++) {
      fail(i, "audio-capture");
      vi.advanceTimersByTime(300);
    }
    expect(h.onError).toHaveBeenCalledWith("マイクが見つかりません");
    expect(instances).toHaveLength(6);
  });

  it("not-allowed はすぐに知らせて、聞き直さない", () => {
    const h = handlers();
    const r = createBrowserRecognizer(h);
    r.start();
    fail(0, "not-allowed");
    vi.advanceTimersByTime(300);
    expect(h.onError).toHaveBeenCalledTimes(1);
    expect(instances).toHaveLength(1);
  });

  it("読み上げで止めたあと、abort の終わりの知らせが来なくても、読み終えたら聞き直す", () => {
    const h = handlers();
    const r = createBrowserRecognizer(h);
    r.start();
    r.setSpeaking(true);
    expect(instances[0].abort).toHaveBeenCalled();
    vi.advanceTimersByTime(1000);
    expect(instances).toHaveLength(1); // 読み上げ中は聞き直さない
    r.setSpeaking(false);
    vi.advanceTimersByTime(400);
    expect(instances).toHaveLength(2);
  });
});
