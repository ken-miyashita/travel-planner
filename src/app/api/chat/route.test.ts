import { beforeEach, describe, expect, it, vi } from "vitest";
import { runChat } from "@/lib/ai";
import { readChatEvents, type ChatEvent } from "@/lib/chat-protocol";
import { createChatTools } from "@/lib/chat-tools";
import { createPlanningTools } from "@/lib/planning-tools";
import { getTrip } from "@/lib/trips";
import { createClient } from "@/lib/supabase/server";
import { CHAT_ALLOWED_PERMISSIONS, TOOL_PERMISSIONS } from "@/lib/tool-permissions";
import { POST } from "./route";

vi.mock("@/lib/ai", () => ({ isAiConfigured: () => Boolean(process.env.ANTHROPIC_API_KEY), runChat: vi.fn() }));
// ツールは本物を作る（作るだけでは Supabase を読まない）。AI に渡すツールの権限を確かめるため
vi.mock("@/lib/chat-tools", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/chat-tools")>();
  return { ...actual, createChatTools: vi.fn(actual.createChatTools) };
});
vi.mock("@/lib/planning-tools", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/planning-tools")>();
  return { ...actual, createPlanningTools: vi.fn(actual.createPlanningTools) };
});
vi.mock("@/lib/trips", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/trips")>()), getTrip: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));

const getUser = vi.fn();
const fakeClient = { auth: { getUser } };

const conversation = { messages: [{ role: "user", content: "京都で保存した場所は？" }] };

function request(body: unknown) {
  return new Request("https://app.example.com/api/chat", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

// 最後に作ったツール（createChatTools が返したもの）
function madeTools() {
  return vi.mocked(createChatTools).mock.results.at(-1)?.value;
}

// 最後に作ったプランのツール（createPlanningTools が返したもの）
function madePlanningTools() {
  return vi.mocked(createPlanningTools).mock.results.at(-1)?.value;
}

async function events(res: Response) {
  const out: ChatEvent[] = [];
  for await (const e of readChatEvents(res.body!)) out.push(e);
  return out;
}

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://test.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test");
  vi.stubEnv("ANTHROPIC_API_KEY", "test-key");
  vi.mocked(createClient).mockResolvedValue(fakeClient as never);
  getUser.mockReset().mockResolvedValue({ data: { user: { id: "user-1" } }, error: null });
  vi.mocked(runChat).mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("POST /api/chat", () => {
  it("Supabase の設定がなければ 500 で、AI も呼ばない", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");

    const res = await POST(request(conversation));

    expect(res.status).toBe(500);
    expect(runChat).not.toHaveBeenCalled();
  });

  it("AI のキーがなければ 503", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");

    const res = await POST(request(conversation));

    expect(res.status).toBe(503);
    expect(runChat).not.toHaveBeenCalled();
  });

  it("ログインしていなければ 401 で、データも AI も使わない", async () => {
    getUser.mockResolvedValue({ data: { user: null }, error: { message: "no session" } });

    const res = await POST(request(conversation));

    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "ログインしていません" });
    expect(createChatTools).not.toHaveBeenCalled();
    expect(runChat).not.toHaveBeenCalled();
  });

  it.each([
    ["JSON でない", "{"],
    ["会話の形が正しくない", { messages: [{ role: "assistant", content: "a" }] }],
  ])("%s なら 400", async (_, body) => {
    const res = await POST(request(body));

    expect(res.status).toBe(400);
    expect(runChat).not.toHaveBeenCalled();
  });

  it("ログイン中の本人の Supabase でツールを作り、返答を NDJSON で少しずつ返す", async () => {
    vi.mocked(runChat).mockImplementation(async (_tools, _messages, emit) => {
      emit({ type: "tool", name: "search_pages" });
      emit({ type: "text", text: "清水寺と" });
      emit({ type: "text", text: "金閣寺です。" });
      return { refused: false };
    });

    const res = await POST(request(conversation));

    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("application/x-ndjson");
    expect(await events(res)).toEqual([
      { type: "tool", name: "search_pages" },
      { type: "text", text: "清水寺と" },
      { type: "text", text: "金閣寺です。" },
      { type: "done" },
    ]);
    expect(createChatTools).toHaveBeenCalledWith(fakeClient);
    expect(runChat).toHaveBeenCalledWith([...madeTools(), ...madePlanningTools()], conversation.messages, expect.any(Function));
  });

  it("AI が答えを断ったら、error を送ってから終える", async () => {
    vi.mocked(runChat).mockResolvedValue({ refused: true });

    const res = await POST(request(conversation));

    expect(await events(res)).toEqual([
      { type: "error", message: "この質問には答えられませんでした" },
      { type: "done" },
    ]);
  });

  it("途中で失敗したら、それまでの返答のあとに error を送り、中身（例外の文言）は出さない", async () => {
    vi.mocked(runChat).mockImplementation(async (_tools, _messages, emit) => {
      emit({ type: "text", text: "調べますね。" });
      throw new Error("secret internal detail");
    });

    const res = await POST(request(conversation));
    const out = await events(res);

    expect(out[0]).toEqual({ type: "text", text: "調べますね。" });
    expect(out[1]).toMatchObject({ type: "error" });
    expect(JSON.stringify(out)).not.toContain("secret internal detail");
  });
});

describe("POST /api/chat（地図で選んだ地点）", () => {
  it("選んだ地点があれば、runChat に一緒に渡す", async () => {
    vi.mocked(runChat).mockResolvedValue({ refused: false });

    const res = await POST(request({ ...conversation, selectedPlaces: ["清水寺", "金閣寺"] }));
    await events(res);

    expect(runChat).toHaveBeenCalledWith([...madeTools(), ...madePlanningTools()], conversation.messages, expect.any(Function), {
      selectedPlaces: ["清水寺", "金閣寺"],
    });
  });

  it("選んだ地点の形が正しくなければ 400 で、AI を呼ばない", async () => {
    const res = await POST(request({ ...conversation, selectedPlaces: "清水寺" }));

    expect(res.status).toBe(400);
    expect(runChat).not.toHaveBeenCalled();
  });
});

describe("POST /api/chat（調べた記録）", () => {
  it("AI が調べた記録があれば、done の前に tools として送る", async () => {
    const calls = [{ id: "toolu_1", name: "search_pages", input: { query: "京都" }, result: "{}" }];
    vi.mocked(runChat).mockImplementation(async (_tools, _messages, emit) => {
      emit({ type: "text", text: "清水寺です。" });
      return { refused: false, calls };
    });

    const res = await POST(request(conversation));

    expect(await events(res)).toEqual([{ type: "text", text: "清水寺です。" }, { type: "tools", calls }, { type: "done" }]);
  });

  it("前の答えに付いた記録を、そのまま runChat に渡す", async () => {
    vi.mocked(runChat).mockResolvedValue({ refused: false });
    const call = { id: "toolu_1", name: "search_pages", input: { query: "京都" }, result: "{}" };
    const messages = [
      { role: "user", content: "京都は？" },
      { role: "assistant", content: "清水寺です。", tools: [call] },
      { role: "user", content: "そこは？" },
    ];

    await events(await POST(request({ messages })));

    expect(vi.mocked(runChat).mock.calls[0][1]).toEqual(messages);
  });
});

describe("POST /api/chat（ツールの権限）", () => {
  it("チャットで許す権限は、保存したページを読むことと、旅行・プラン・自宅の読み書きと、場所の検索と、画面に出すこと", () => {
    expect([...CHAT_ALLOWED_PERMISSIONS].sort()).toEqual([
      "delete_trips_plans",
      "read_pages",
      "read_trips",
      "search_places",
      "show_on_screen",
      "write_home",
      "write_plans",
      "write_trips",
    ]);
  });

  it("AI に渡すツールは、どれも権限の表にあり、チャットで許した権限の中に収まる", async () => {
    vi.mocked(runChat).mockResolvedValue({ refused: false });

    await events(await POST(request(conversation)));

    const tools = vi.mocked(runChat).mock.calls[0][0] as { name: string }[];
    expect(tools.length).toBeGreaterThan(0);
    for (const tool of tools) {
      expect(Object.hasOwn(TOOL_PERMISSIONS, tool.name)).toBe(true);
      for (const permission of TOOL_PERMISSIONS[tool.name]) expect(CHAT_ALLOWED_PERMISSIONS.has(permission)).toBe(true);
    }
  });

  it("AI に渡すツールは、この 19 個だけ（いつのまにか増えないように、名前を書いて確かめる）", async () => {
    vi.mocked(runChat).mockResolvedValue({ refused: false });

    await events(await POST(request(conversation)));

    const tools = vi.mocked(runChat).mock.calls[0][0] as { name: string }[];
    // stop_planning は、これから足すツール。足す前も後も通るように除いて比べる（足すときに、正確な一覧を確かめるテストを足す）
    expect(tools.map((t) => t.name).filter((name) => name !== "stop_planning").sort()).toEqual([
      "choose_lodging",
      "compare_plans",
      "count_pages",
      "create_trip",
      "delete_plan",
      "delete_trip",
      "find_lodging",
      "find_places_by_tags",
      "get_place",
      "list_trips",
      "propose_transport_options",
      "save_plan",
      "search_pages",
      "set_home",
      "set_plan_status",
      "show_plan",
      "show_trip",
      "start_planning",
      "update_trip",
    ]);
  });

  it("プランのツールが画面に送る知らせは、返答の流れに乗る", async () => {
    vi.mocked(runChat).mockImplementation(async (tools) => {
      const propose = (tools as { name: string; run: (i: unknown) => Promise<unknown> }[]).find(
        (t) => t.name === "propose_transport_options",
      );
      await propose!.run({
        options: [
          { label: "電車だけ", modes: ["train"], minutes: 300, yen: 30000 },
          { label: "自家用車", modes: ["car"], minutes: 420, yen: 20000 },
        ],
      });
      return { refused: false };
    });

    const out = await events(await POST(request(conversation)));

    expect(out).toContainEqual({
      type: "widget",
      widget: {
        kind: "transport_options",
        options: [
          { id: "a", label: "電車だけ", modes: ["train"], minutes: 300, yen: 30000, source: "ai_estimate" },
          { id: "b", label: "自家用車", modes: ["car"], minutes: 420, yen: 20000, source: "ai_estimate" },
        ],
      },
    });
    expect(out.at(-1)).toEqual({ type: "done" });
  });

  it("権限の表にないツールがあれば 500 で、AI を呼ばない", async () => {
    vi.mocked(createChatTools).mockReturnValueOnce([{ name: "unknown_tool" }] as never);

    const res = await POST(request(conversation));

    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "AI に渡すツールの設定が正しくありません" });
    expect(runChat).not.toHaveBeenCalled();
  });
});

describe("POST /api/chat（開いている旅行）", () => {
  const tripId = "11111111-1111-4111-8111-111111111111";
  const planId = "22222222-2222-4222-8222-222222222222";
  const origin = { name: "横浜駅", lat: 35.46, lng: 139.62 };
  const trip = { id: tripId, name: "北陸旅行", status: "planning" as const, origin, when: null, places: ["兼六園"], updatedAt: "2026-12-25T00:00:00Z" };
  const plan = {
    id: planId,
    tripId,
    name: "電車",
    status: "draft" as const,
    days: [{ spots: [{ name: "兼六園", lat: 36.56, lng: 136.66 }], legs: [], lodging: null }],
  };
  const lastOptions = () => vi.mocked(runChat).mock.calls[0][3];

  beforeEach(() => {
    vi.mocked(getTrip).mockReset();
    vi.mocked(runChat).mockResolvedValue({ refused: false });
  });

  it("id から旅行を読み直し、地図に出しているプランの中身と一緒に AI に渡す", async () => {
    vi.mocked(getTrip).mockResolvedValue({ trip, plans: [plan] });

    await events(await POST(request({ ...conversation, openTrip: { kind: "trip", tripId, planId } })));

    expect(getTrip).toHaveBeenCalledWith(tripId);
    expect(lastOptions()).toMatchObject({
      openTrip: {
        kind: "trip",
        trip: { trip_id: tripId, name: "北陸旅行" },
        shownPlan: { plan_id: planId, days: [{ spots: ["兼六園"], legs: [], lodging: null }] },
      },
    });
  });

  it("下書きなら、下書きと伝える", async () => {
    await events(await POST(request({ ...conversation, openTrip: { kind: "draft" } })));
    expect(getTrip).not.toHaveBeenCalled();
    expect(lastOptions()).toEqual({ openTrip: { kind: "draft" } });
  });

  it("もう消えた旅行なら、なしとして扱う", async () => {
    vi.mocked(getTrip).mockResolvedValue(null);
    await events(await POST(request({ ...conversation, openTrip: { kind: "trip", tripId, planId: null } })));
    expect(lastOptions()).toBeUndefined();
  });

  it("形が正しくなければ 400、読めなければ 500 で、AI を呼ばない", async () => {
    expect((await POST(request({ ...conversation, openTrip: { kind: "trip", tripId: "x" } }))).status).toBe(400);
    vi.mocked(getTrip).mockRejectedValue(new Error("secret internal detail"));
    const res = await POST(request({ ...conversation, openTrip: { kind: "trip", tripId, planId } }));
    expect(res.status).toBe(500);
    expect(await res.text()).not.toContain("secret");
    expect(runChat).not.toHaveBeenCalled();
  });

  it("AI に渡すツールは、stop_planning を含めて 20 個だけ", async () => {
    await events(await POST(request(conversation)));
    const names = (vi.mocked(runChat).mock.calls[0][0] as { name: string }[]).map((t) => t.name);
    expect(names).toHaveLength(20);
    expect(names).toContain("stop_planning");
  });
});
