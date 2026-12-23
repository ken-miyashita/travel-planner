// 文を声にする（Google Cloud Text-to-Speech の Chirp 3: HD）。サーバー側だけで使う
// （docs/plan-develop-voice.md の段階 3）。
//
// キーは Geocoding と同じサーバー用のキー（GOOGLE_MAPS_SERVER_API_KEY）を使う。
// キーに Cloud Text-to-Speech API の許可が要る。

export const TTS_VOICE = "ja-JP-Chirp3-HD-Aoede";
export const TTS_SPEAKING_RATE = 1.1; // ブラウザの声と同じ速さ
export const MAX_TTS_TEXT_LENGTH = 500; // 1 回に声にする文の長さの上限（使いすぎを防ぐ）

export function isTtsConfigured() {
  return Boolean(process.env.GOOGLE_MAPS_SERVER_API_KEY);
}

// 声にする文を取り出す。空や長すぎる文、文字列でないものは null
export function parseTtsRequest(body: unknown): string | null {
  if (typeof body !== "object" || body === null) return null;
  const text = (body as { text?: unknown }).text;
  if (typeof text !== "string") return null;
  const trimmed = text.trim();
  if (!trimmed || trimmed.length > MAX_TTS_TEXT_LENGTH) return null;
  return trimmed;
}

// MP3 の中身を返す。キーがない、または失敗したら null
export async function synthesizeSpeech(text: string): Promise<Uint8Array | null> {
  const key = process.env.GOOGLE_MAPS_SERVER_API_KEY;
  if (!key) return null;

  try {
    const res = await fetch("https://texttospeech.googleapis.com/v1/text:synthesize", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Goog-Api-Key": key },
      body: JSON.stringify({
        input: { text },
        voice: { languageCode: "ja-JP", name: TTS_VOICE },
        audioConfig: { audioEncoding: "MP3", speakingRate: TTS_SPEAKING_RATE },
      }),
      cache: "no-store",
    });
    if (!res.ok) {
      // 本文にはキーが入らないが、念のため状態コードだけを出す
      console.error(`読み上げの音声を作れませんでした: ${res.status}`);
      return null;
    }
    const body = (await res.json()) as { audioContent?: string };
    if (!body.audioContent) return null;
    return new Uint8Array(Buffer.from(body.audioContent, "base64"));
  } catch (e) {
    console.error("読み上げの音声を作れませんでした", e);
    return null;
  }
}
