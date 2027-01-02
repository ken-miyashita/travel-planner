// サーバーに送る録音の形。画面側（lib/voice/）とサーバー側（lib/stt.ts）の両方で使う。
// 16 ビットの符号付き整数（リトルエンディアン）、モノラル

export const STT_SAMPLE_RATE = 16_000;
export const MAX_UTTERANCE_MS = 50_000; // Google が 1 回で受け取れるのは 1 分まで
// 区切りの前後の分だけ余裕を持たせる
export const MAX_STT_BYTES = ((MAX_UTTERANCE_MS + 5_000) / 1000) * STT_SAMPLE_RATE * 2;
