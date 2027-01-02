import { isSttConfigured, transcribeSpeech } from "@/lib/stt";
import { MAX_STT_BYTES } from "@/lib/stt-format";
import { getSupabaseEnv } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";

// AI パネルの聞き取り（クラウドの方式）。録音（形は lib/stt-format.ts）を受け取り、文字を返す。
// ログインは /api/tts と同じく cookie のセッションで確かめ、未ログインなら 401 を返す。
export async function POST(request: Request) {
  if (!getSupabaseEnv()) return Response.json({ error: "サーバーの Supabase 設定がありません" }, { status: 500 });
  if (!isSttConfigured()) return Response.json({ error: "聞き取りの設定（GOOGLE_MAPS_SERVER_API_KEY）がありません" }, { status: 503 });

  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return Response.json({ error: "ログインしていません" }, { status: 401 });

  if (Number(request.headers.get("content-length") ?? 0) > MAX_STT_BYTES) {
    return Response.json({ error: "録音が長すぎます" }, { status: 413 });
  }
  const audio = new Uint8Array(await request.arrayBuffer());
  if (audio.length > MAX_STT_BYTES) return Response.json({ error: "録音が長すぎます" }, { status: 413 });
  if (audio.length === 0 || audio.length % 2 !== 0) return Response.json({ error: "録音の形が正しくありません" }, { status: 400 });

  const text = await transcribeSpeech(audio);
  if (text === null) return Response.json({ error: "声を文字にできませんでした" }, { status: 502 });
  return Response.json({ text }, { headers: { "cache-control": "no-store" } });
}
