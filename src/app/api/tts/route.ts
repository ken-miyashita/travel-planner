import { getSupabaseEnv } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";
import { isTtsConfigured, parseTtsRequest, synthesizeSpeech } from "@/lib/tts";

// チャットパネルの読み上げ（Google の声）。1 文を受け取り、MP3 を返す。
// ログインは /api/chat と同じく cookie のセッションで確かめ、未ログインなら 401 を返す。
export async function POST(request: Request) {
  if (!getSupabaseEnv()) return Response.json({ error: "サーバーの Supabase 設定がありません" }, { status: 500 });
  if (!isTtsConfigured()) return Response.json({ error: "読み上げの設定（GOOGLE_MAPS_SERVER_API_KEY）がありません" }, { status: 503 });

  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return Response.json({ error: "ログインしていません" }, { status: 401 });

  const text = parseTtsRequest(await request.json().catch(() => null));
  if (!text) return Response.json({ error: "読み上げる文の形が正しくありません" }, { status: 400 });

  const audio = await synthesizeSpeech(text);
  if (!audio) return Response.json({ error: "読み上げの音声を作れませんでした" }, { status: 502 });

  return new Response(audio.buffer as ArrayBuffer, {
    headers: { "content-type": "audio/mpeg", "cache-control": "no-store" },
  });
}
