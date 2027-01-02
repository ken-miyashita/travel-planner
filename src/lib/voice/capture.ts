// マイクを開いたままにし、エコーキャンセルをかけた音を、短い区切り（フレーム）で渡し続ける。
// クラウドの方式（cloud.ts）で使う。ブラウザの中でしか動かない。

import { STT_SAMPLE_RATE } from "../stt-format";
import { MEASURE_STEP_MS } from "./voice-activity";

export const FRAME_SAMPLES = (STT_SAMPLE_RATE * MEASURE_STEP_MS) / 1000;

export type CaptureHandlers = {
  onFrame: (samples: Float32Array) => void; // FRAME_SAMPLES 個ずつ
  onMutedChange: (muted: boolean) => void; // 電話などで、ブラウザがマイクを一時的に止めた
  onEnded: () => void; // マイクが外れたなど。開き直しがいる
};

export type Capture = {
  echoCancelled: boolean;
  resume: () => void; // 音の処理が止まっていたら、動かし直す
  close: () => void;
};

export type OpenCapture = (handlers: CaptureHandlers) => Promise<Capture>;

export function isCaptureSupported(): boolean {
  return (
    typeof navigator !== "undefined" &&
    typeof navigator.mediaDevices?.getUserMedia === "function" &&
    typeof AudioContext !== "undefined" &&
    typeof AudioWorkletNode !== "undefined"
  );
}

// 音の処理の中で動くコード。別のファイルにせず、文字列から読み込む。出力は書かないので、無音のまま
const WORKLET = `
registerProcessor("pcm-frames", class extends AudioWorkletProcessor {
  constructor() {
    super();
    this.frame = new Float32Array(${FRAME_SAMPLES});
    this.filled = 0;
  }
  process(inputs) {
    const input = inputs[0][0];
    if (!input) return true;
    for (let i = 0; i < input.length; i++) {
      this.frame[this.filled++] = input[i];
      if (this.filled === this.frame.length) {
        this.port.postMessage(this.frame);
        this.filled = 0;
      }
    }
    return true;
  }
});
`;

export const openMicrophoneCapture: OpenCapture = async (handlers) => {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
  });
  const track = stream.getAudioTracks()[0];
  let context: AudioContext | null = null;
  const close = () => {
    track.onmute = track.onunmute = track.onended = null;
    track.stop();
    if (context) {
      context.onstatechange = null;
      void context.close().catch(() => {});
    }
  };

  try {
    const c = new AudioContext({ sampleRate: STT_SAMPLE_RATE });
    context = c;
    const url = URL.createObjectURL(new Blob([WORKLET], { type: "text/javascript" }));
    try {
      await c.audioWorklet.addModule(url);
    } finally {
      URL.revokeObjectURL(url);
    }
    const node = new AudioWorkletNode(c, "pcm-frames", { channelCount: 1, channelCountMode: "explicit" });
    node.port.onmessage = (e: MessageEvent<Float32Array>) => handlers.onFrame(e.data);
    c.createMediaStreamSource(stream).connect(node);
    node.connect(c.destination); // つながないと、動かないブラウザがある。鳴るのは無音

    const resume = () => {
      if (c.state !== "running") void c.resume().catch(() => {});
    };
    c.onstatechange = resume;
    resume();
    track.onmute = () => handlers.onMutedChange(true);
    track.onunmute = () => handlers.onMutedChange(false);
    track.onended = () => handlers.onEnded();
    return { echoCancelled: track.getSettings().echoCancellation === true, resume, close };
  } catch (e) {
    close();
    throw e;
  }
};
