import { isAiConfigured, runChat, type OpenTripContext } from "@/lib/ai";
import { encodeChatEvent, parseChatRequest, parseOpenTrip, parseSelectedPlaces, type ChatEvent } from "@/lib/chat-protocol";
import { createChatTools } from "@/lib/chat-tools";
import { placesFromSearch } from "@/lib/show-places";
import { toDraftDays } from "@/lib/plan-builder";
import { createPlanningTools, tripSummary } from "@/lib/planning-tools";
import { getSupabaseEnv } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";
import { getTrip } from "@/lib/trips";
import { CHAT_ALLOWED_PERMISSIONS, checkToolPermissions } from "@/lib/tool-permissions";

// AI パネルからの会話。返答は NDJSON（1 行 1 つの JSON）で少しずつ返す。
//
// 画面から同じサイトに fetch するので、ログインは cookie のセッションで確かめる。
// requireUser() は未ログインなら /login に転送するが、fetch には転送ではなく 401 を返したいので、
// ここでは自分で確かめる。/api/* は proxy.ts のログイン転送の対象外。
export async function POST(request: Request) {
  if (!getSupabaseEnv()) return Response.json({ error: "サーバーの Supabase 設定がありません" }, { status: 500 });
  if (!isAiConfigured()) return Response.json({ error: "AI の設定（ANTHROPIC_API_KEY）がありません" }, { status: 503 });

  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return Response.json({ error: "ログインしていません" }, { status: 401 });

  const body: unknown = await request.json().catch(() => null);
  const messages = parseChatRequest(body);
  if (!messages) return Response.json({ error: "会話の形が正しくありません" }, { status: 400 });
  // 地図で選んでいる地点（段階 4）。選んでいなければ空
  const selectedPlaces = parseSelectedPlaces(body);
  if (!selectedPlaces) return Response.json({ error: "選んだ地点の形が正しくありません" }, { status: 400 });

  // 開いている旅行。なければ「なし」。名前や中身は画面から受け取らず、id から読み直す
  const openTripRequest = parseOpenTrip(body);
  if (!openTripRequest) return Response.json({ error: "開いている旅行の形が正しくありません" }, { status: 400 });
  let openTrip: OpenTripContext = { kind: "none" };
  if (openTripRequest.kind === "trip") {
    try {
      const loaded = await getTrip(openTripRequest.tripId);
      // ほかの画面で消した旅行なら「なし」のまま
      if (loaded) {
        const shown = loaded.plans.find((p) => p.id === openTripRequest.planId);
        openTrip = {
          kind: "trip",
          trip: tripSummary(loaded.trip, loaded.plans),
          shownPlan: shown ? { plan_id: shown.id, name: shown.name, days: toDraftDays(shown.days) } : null,
        };
      }
    } catch (e) {
      console.error("開いている旅行を読めませんでした", e);
      return Response.json({ error: "開いている旅行を読めませんでした。少し待ってからもう一度話しかけてください" }, { status: 500 });
    }
  } else {
    openTrip = openTripRequest;
  }
  const options = {
    ...(selectedPlaces.length > 0 && { selectedPlaces }),
    ...(openTrip.kind !== "none" && { openTrip }), // 省くと「なし」として AI に伝わる
  };

  // プランのツールは、結果を画面にも送る。送り先（返答のストリーム）はまだないので、できたらそこへ回す
  let emit: (event: ChatEvent) => void = () => {};
  // 保存したページを調べるツールと、旅行プランを作るツール
  const tools = [...createChatTools(supabase), ...createPlanningTools(supabase, (event) => emit(event))];
  // AI に渡す前に、どのツールも権限の表に載っていて、チャットで許した権限の中に収まるかを確かめる（lib/tool-permissions.ts）
  const check = checkToolPermissions(tools, CHAT_ALLOWED_PERMISSIONS);
  if (!check.ok) {
    console.error("AI に渡すツールの権限が正しくありません", check.error);
    return Response.json({ error: "AI に渡すツールの設定が正しくありません" }, { status: 500 });
  }
  const encoder = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: ChatEvent) => controller.enqueue(encoder.encode(encodeChatEvent(event)));
      emit = send;
      try {
        const { refused, calls } =
          Object.keys(options).length > 0
            ? await runChat(tools, messages, send, options)
            : await runChat(tools, messages, send);
        if (refused) send({ type: "error", message: "この質問には答えられませんでした" });
        // この回に調べた記録。画面が答えと一緒に持っておき、次に話しかけるときに送り直す
        if (calls?.length) {
          send({ type: "tools", calls });
          // 検索で見つけた場所は、地図でも選んだ状態にする
          const places = placesFromSearch(calls);
          if (places.length > 0) send({ type: "show_places", places });
        }
        send({ type: "done" });
      } catch (e) {
        console.error("チャットに失敗", e);
        send({ type: "error", message: "返答を作れませんでした。少し待ってからもう一度話しかけてください" });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "content-type": "application/x-ndjson; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}
