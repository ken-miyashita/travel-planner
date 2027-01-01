// エコーキャンセルをかけたマイク。アプリが鳴らしている読み上げの声を、音の段階でマイクの音から引く。
// 音声認識（browser.ts）に渡す。ブラウザの中でしか動かない。

import { measure, MEASURE_WINDOW_MS, type Measure } from "./voice-activity";

export type Microphone = {
  // 音声認識にマイクの音（トラック）を渡せる環境か
  supported: () => boolean;
  // 開いたトラックは、使い終わったら stop() で閉じる（閉じないと、ブラウザのマイク使用中の印が消えない）
  open: () => Promise<MediaStreamTrack>;
  // 開いたトラックの、いまの音を測る
  meter: (track: MediaStreamTrack) => Meter;
};

export type Meter = {
  read: () => Measure;
  close: () => void;
};

// エコーキャンセルが効かないマイクしか開けなかった
export class NoEchoCancellationError extends Error {}

// 音声認識の start() にトラックを渡せるのは、パソコンの Chrome のこの版から
const MIN_CHROME = 135;

type Navigator = { userAgent: string; maxTouchPoints: number };

// 渡せないブラウザは、渡したトラックを黙って無視することがある。エラーにならないので、種類と版で見分ける
export function canPassTrack({ userAgent, maxTouchPoints }: Navigator): boolean {
  if (/Android|Mobile|Edg|OPR/.test(userAgent)) return false;
  // Android の「PC 版サイト」は、パソコンの Linux と名乗る
  if (/Linux/.test(userAgent) && maxTouchPoints > 0) return false;
  const version = userAgent.match(/Chrome\/(\d+)/)?.[1];
  return version !== undefined && Number(version) >= MIN_CHROME;
}

export const echoCancelledMicrophone: Microphone = {
  supported: () => typeof navigator !== "undefined" && typeof navigator.mediaDevices?.getUserMedia === "function" && canPassTrack(navigator),
  async open() {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
    const track = stream.getAudioTracks()[0];
    if (!track.getSettings().echoCancellation) {
      track.stop();
      throw new NoEchoCancellationError("エコーキャンセルが効きません");
    }
    return track;
  },
  meter(track) {
    const context = new AudioContext();
    const analyser = context.createAnalyser();
    const length = Math.round((context.sampleRate * MEASURE_WINDOW_MS) / 1000);
    analyser.fftSize = 2 ** Math.ceil(Math.log2(length)); // 2 の累乗しか選べないので、大きめに受け取って新しい分だけを使う
    context.createMediaStreamSource(new MediaStream([track])).connect(analyser);
    void context.resume();
    const samples = new Float32Array(analyser.fftSize);
    return {
      read() {
        analyser.getFloatTimeDomainData(samples);
        return measure(samples.subarray(-length), context.sampleRate);
      },
      close: () => void context.close(),
    };
  },
};
