// 録音した声を文字にする（Google Cloud Speech-to-Text）。サーバー側だけで使う。
//
// キーは読み上げと同じサーバー用のキー（GOOGLE_MAPS_SERVER_API_KEY）を使う。
// キーに Cloud Speech-to-Text API の許可が要る。録音は保存しない。

import { STT_SAMPLE_RATE } from "./stt-format";

export function isSttConfigured() {
  return Boolean(process.env.GOOGLE_MAPS_SERVER_API_KEY);
}

// 聞き取った文字を返す。言葉がなければ空文字、キーがないか失敗したら null
export async function transcribeSpeech(audio: Uint8Array): Promise<string | null> {
  const key = process.env.GOOGLE_MAPS_SERVER_API_KEY;
  if (!key) return null;

  try {
    const res = await fetch("https://speech.googleapis.com/v1/speech:recognize", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Goog-Api-Key": key },
      body: JSON.stringify({
        config: {
          encoding: "LINEAR16",
          sampleRateHertz: STT_SAMPLE_RATE,
          languageCode: "ja-JP",
          model: "latest_long",
          enableAutomaticPunctuation: true,
        },
        audio: { content: Buffer.from(audio).toString("base64") },
      }),
      cache: "no-store",
    });
    if (!res.ok) {
      console.error(`声を文字にできませんでした: ${res.status}`);
      return null;
    }
    const body = (await res.json()) as { results?: { alternatives?: { transcript?: string }[] }[] };
    return (body.results ?? [])
      .map((r) => r.alternatives?.[0]?.transcript ?? "")
      .join("")
      .trim();
  } catch (e) {
    console.error("声を文字にできませんでした", e);
    return null;
  }
}
