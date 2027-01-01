import { describe, expect, it, vi } from "vitest";
import { createGoogleSpeaker, type AudioPlayer } from "./google";

// 届くのを外から決められる音声と、外から鳴り終わらせられる偽の部品で、順番を確かめる

type Pending = { text: string; resolve: (b: Blob) => void; reject: (e: unknown) => void; signal: AbortSignal };
type FakePlayer = AudioPlayer & { text: string; start: () => void; end: () => void; fail: () => void; stopped: boolean };

function setup() {
  const requests: Pending[] = [];
  const players: FakePlayer[] = [];
  const log: string[] = [];
  const onError = vi.fn();

  const speaker = createGoogleSpeaker({
    fetchAudio: (text, signal) =>
      new Promise<Blob>((resolve, reject) => {
        requests.push({ text, resolve, reject, signal });
      }),
    createPlayer: (audio) => {
      let handlers: Parameters<AudioPlayer["play"]>[0] | null = null;
      const player: FakePlayer = {
        text: "",
        stopped: false,
        play: (h) => {
          handlers = h;
        },
        stop: () => {
          player.stopped = true;
        },
        start: () => handlers?.onStart(),
        end: () => handlers?.onEnd(),
        fail: () => handlers?.onError(),
      };
      void audio.text().then((t) => {
        player.text = t;
      });
      players.push(player);
      return player;
    },
    onError,
  });

  const say = (text: string) =>
    speaker.speak(text, {
      onStart: () => log.push(`start:${text}`),
      onEnd: () => log.push(`end:${text}`),
    });

  return { speaker, requests, players, log, onError, say };
}

const flush = () => new Promise((r) => setTimeout(r, 0));
const blob = (text: string) => new Blob([text]);

describe("createGoogleSpeaker", () => {
  it("積んだ文の音声はすぐに頼み、前の文が鳴り終わってから次を鳴らす", async () => {
    const { requests, players, log, say } = setup();

    say("一つ目。");
    say("二つ目。");
    // 二つ目も、一つ目を鳴らしている間に頼んでおく
    expect(requests.map((r) => r.text)).toEqual(["一つ目。", "二つ目。"]);

    requests[1].resolve(blob("二つ目。")); // 二つ目が先に届いても
    await flush();
    expect(players).toHaveLength(0); // 一つ目より先には鳴らさない

    requests[0].resolve(blob("一つ目。"));
    await flush();
    expect(players).toHaveLength(1);
    players[0].start();
    players[0].end();
    await flush();

    expect(players).toHaveLength(2);
    players[1].start();
    players[1].end();
    expect(log).toEqual(["start:一つ目。", "end:一つ目。", "start:二つ目。", "end:二つ目。"]);
  });

  it("鳴らしている間と、積んだ文が残っている間は読み上げ中", async () => {
    const { speaker, requests, players, say } = setup();
    expect(speaker.isSpeaking()).toBe(false);

    say("一つ目。");
    expect(speaker.isSpeaking()).toBe(true); // 音声を待っている間も

    requests[0].resolve(blob("一つ目。"));
    await flush();
    players[0].end();
    expect(speaker.isSpeaking()).toBe(false);
  });

  it("止めると、鳴らしている音を止め、頼んでいる音声も取りやめ、あとの知らせは数えない", async () => {
    const { speaker, requests, players, log, say } = setup();

    say("一つ目。");
    say("二つ目。");
    requests[0].resolve(blob("一つ目。"));
    await flush();
    players[0].start();

    speaker.cancel();

    expect(players[0].stopped).toBe(true);
    expect(requests.every((r) => r.signal.aborted)).toBe(true);
    expect(speaker.isSpeaking()).toBe(false);

    // 止める前の知らせが遅れて届いても、何も起こらない
    players[0].end();
    requests[1].resolve(blob("二つ目。"));
    await flush();
    expect(players).toHaveLength(1);
    expect(log).toEqual(["start:一つ目。"]);
  });

  it("止めたあとに積んだ文は、新しく頼んで鳴らす", async () => {
    const { speaker, requests, players, log, say } = setup();

    say("前の文。");
    speaker.cancel();
    say("次の文。");

    expect(requests[1].signal.aborted).toBe(false);
    requests[1].resolve(blob("次の文。"));
    await flush();
    expect(players).toHaveLength(1);
    players[0].start();
    expect(log).toEqual(["start:次の文。"]);
  });

  it("音声を受け取れなかった文は飛ばして知らせ、次の文に進む", async () => {
    const { requests, players, log, say, onError } = setup();

    say("一つ目。");
    say("二つ目。");
    requests[0].reject(new Error("502"));
    requests[1].resolve(blob("二つ目。"));
    await flush();

    expect(onError).toHaveBeenCalledTimes(1);
    expect(players).toHaveLength(1);
    players[0].start();
    expect(log).toEqual(["end:一つ目。", "start:二つ目。"]);
  });

  it("鳴らせなかった文も飛ばして知らせ、次の文に進む", async () => {
    const { requests, players, say, onError } = setup();

    say("一つ目。");
    say("二つ目。");
    requests[0].resolve(blob("一つ目。"));
    requests[1].resolve(blob("二つ目。"));
    await flush();
    players[0].fail();
    await flush();

    expect(onError).toHaveBeenCalledTimes(1);
    expect(players).toHaveLength(2);
  });
});

describe("読み上げ中かどうかの知らせ", () => {
  function setupSpeaking() {
    const ends: (() => void)[] = [];
    const onSpeakingChange = vi.fn();
    const fetchAudio = vi.fn(async () => blob("a"));
    const speaker = createGoogleSpeaker({
      fetchAudio,
      createPlayer: () => ({ play: (h) => void ends.push(h.onEnd), stop: () => {} }),
      onSpeakingChange,
    });
    return { speaker, ends, onSpeakingChange, fetchAudio };
  }

  it("最初の文を積んだときと、最後の文を読み終えたときだけ知らせる", async () => {
    const { speaker, ends, onSpeakingChange } = setupSpeaking();
    speaker.speak("一つ目。");
    speaker.speak("二つ目。");
    await flush();
    ends[0]();
    await flush();
    expect(onSpeakingChange.mock.calls).toEqual([[true]]);
    ends[1]();
    expect(onSpeakingChange.mock.calls).toEqual([[true], [false]]);
  });

  it("止めたときも知らせる。読んでいなければ知らせない", () => {
    const { speaker, onSpeakingChange } = setupSpeaking();
    speaker.cancel();
    expect(onSpeakingChange).not.toHaveBeenCalled();
    speaker.speak("一つ目。");
    speaker.cancel();
    expect(onSpeakingChange.mock.calls).toEqual([[true], [false]]);
  });

  it("音声を受け取れなかったときも、終わったと知らせる", async () => {
    const { speaker, onSpeakingChange, fetchAudio } = setupSpeaking();
    fetchAudio.mockRejectedValue(new Error("502"));
    speaker.speak("一つ目。");
    await flush();
    expect(onSpeakingChange.mock.calls).toEqual([[true], [false]]);
  });
});

describe("読み上げの音量", () => {
  function setupVolume() {
    const volumes: number[][] = [];
    const ends: (() => void)[] = [];
    const speaker = createGoogleSpeaker({
      fetchAudio: async () => blob("a"),
      createPlayer: () => {
        const own: number[] = [];
        volumes.push(own);
        return { play: (h) => void ends.push(h.onEnd), stop: () => {}, setVolume: (v) => void own.push(v) };
      },
    });
    return { speaker, volumes, ends };
  }

  it("下げて、元に戻せる。下げている間は、次の文も小さく読む", async () => {
    const { speaker, volumes, ends } = setupVolume();
    speaker.speak("一つ目。");
    speaker.speak("二つ目。");
    await flush();
    speaker.setDucked(true);
    ends[0]();
    await flush();
    speaker.setDucked(false);
    expect(volumes).toEqual([[0.2], [0.2, 1]]);
  });

  it("止めたら、次の返答は元の音量で読む", async () => {
    const { speaker, volumes } = setupVolume();
    speaker.speak("一つ目。");
    await flush();
    speaker.setDucked(true);
    speaker.cancel();
    speaker.speak("二つ目。");
    await flush();
    expect(volumes).toEqual([[0.2], []]);
  });
});
