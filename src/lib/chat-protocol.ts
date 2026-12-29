import type { OpenTrip } from "./plan";
import type { ChatWidget, PlanEvent } from "./plan-events";

// AI パネル（ブラウザ）と /api/chat（サーバー）のやり取りの形。両方から使う。
//
// ブラウザは、それまでの会話を送る。サーバーは、返答を少しずつ
// 1 行 1 つの JSON（NDJSON）で返す。音声に切り替えても、この形はそのまま使う。
//
// AI の答えには、その回に AI がツールで調べた記録（tools）を付けて持っておく。
// 次に話しかけるときに一緒に送ると、AI は前の回に自分が何を調べたかが分かる。
// 記録が大きくなりすぎないよう、直近 MAX_TURNS_WITH_TOOLS 回の答えの分だけを送る。

// AI がツールで調べた記録 1 つ。id は Claude API のツール呼び出しの id
export type ToolCallRecord = { id: string; name: string; input: Record<string, unknown>; result: string };

// widgets は、AI の返答と一緒に会話欄に出す部品（プラン作り）。画面の中だけで持ち、サーバーには送らない
export type ChatMessage = { role: "user" | "assistant"; content: string; tools?: ToolCallRecord[]; widgets?: ChatWidget[] };

export type ChatEvent =
  | { type: "text"; text: string } // 返答の文字の断片
  | { type: "tool"; name: string } // データを調べ始めた（画面に「調べています」と出す）
  | { type: "tools"; calls: ToolCallRecord[] } // この回に調べた記録（返答の最後に 1 回）
  | { type: "show_places"; places: string[] } // 探して見つけた場所（地名）を、地図で選んだ状態にする
  | { type: "done" }
  | { type: "error"; message: string }
  | PlanEvent; // プラン作りの出来事（plan-events.ts）

export const MAX_MESSAGES = 40;
export const MAX_MESSAGE_LENGTH = 4000;
export const MAX_TOOL_CALLS_PER_TURN = 10;
export const MAX_TOOL_INPUT_LENGTH = 2000;
export const MAX_TOOL_RESULT_LENGTH = 4000;
export const MAX_TURNS_WITH_TOOLS = 6;

const TOOL_ID = /^[A-Za-z0-9_-]{1,100}$/;
const TOOL_NAME = /^[A-Za-z0-9_-]{1,64}$/;

// 調べた記録を確かめる。形がおかしければ null。
export function parseToolCalls(value: unknown): ToolCallRecord[] | null {
  if (!Array.isArray(value) || value.length > MAX_TOOL_CALLS_PER_TURN) return null;
  const result: ToolCallRecord[] = [];
  for (const c of value) {
    if (typeof c !== "object" || c === null) return null;
    const { id, name, input, result: out } = c as Record<string, unknown>;
    if (typeof id !== "string" || !TOOL_ID.test(id)) return null;
    if (typeof name !== "string" || !TOOL_NAME.test(name)) return null;
    if (typeof input !== "object" || input === null || Array.isArray(input)) return null;
    if (JSON.stringify(input).length > MAX_TOOL_INPUT_LENGTH) return null;
    if (typeof out !== "string" || out.length > MAX_TOOL_RESULT_LENGTH) return null;
    result.push({ id, name, input: input as Record<string, unknown>, result: out });
  }
  return result;
}

// 調べた結果が長すぎるときは切り詰める（記録として送り直せる大きさにする）
export function truncateToolResult(result: string): string {
  const mark = "…（長いので省略）";
  return result.length <= MAX_TOOL_RESULT_LENGTH ? result : result.slice(0, MAX_TOOL_RESULT_LENGTH - mark.length) + mark;
}

// 調べた記録は、直近 keep 回の答えの分だけを残す
export function trimToolRecords(messages: ChatMessage[], keep = MAX_TURNS_WITH_TOOLS): ChatMessage[] {
  let seen = 0;
  const out = [...messages];
  for (let i = out.length - 1; i >= 0; i--) {
    const m = out[i];
    if (m.role !== "assistant" || !m.tools) continue;
    seen += 1;
    if (seen > keep) out[i] = { role: m.role, content: m.content };
  }
  return out;
}

// 送られてきた会話を確かめる。形がおかしければ null。
// user から始まり、user と assistant が交互に並び、user で終わること。
export function parseChatRequest(body: unknown): ChatMessage[] | null {
  if (typeof body !== "object" || body === null) return null;
  const messages = (body as { messages?: unknown }).messages;
  if (!Array.isArray(messages) || messages.length === 0 || messages.length > MAX_MESSAGES) return null;

  const result: ChatMessage[] = [];
  for (const [i, m] of messages.entries()) {
    if (typeof m !== "object" || m === null) return null;
    const { role, content, tools } = m as { role?: unknown; content?: unknown; tools?: unknown };
    const expected = i % 2 === 0 ? "user" : "assistant";
    if (role !== expected) return null;
    if (typeof content !== "string") return null;
    const text = content.trim();
    if (text.length === 0 || text.length > MAX_MESSAGE_LENGTH) return null;
    if (tools === undefined) {
      result.push({ role: expected, content: text });
      continue;
    }
    // 調べた記録を付けられるのは、AI の答えだけ
    if (expected !== "assistant") return null;
    const calls = parseToolCalls(tools);
    if (!calls) return null;
    result.push(calls.length > 0 ? { role: expected, content: text, tools: calls } : { role: expected, content: text });
  }
  if (result[result.length - 1].role !== "user") return null;
  return result;
}

export const MAX_SELECTED_PLACES = 20;
export const MAX_PLACE_LENGTH = 100;

// 地図で選んでいる地点（地名の一覧）を確かめる。送られていなければ空。形がおかしければ null。
// 同じ地名は 1 つにまとめる。
export function parseSelectedPlaces(body: unknown): string[] | null {
  if (typeof body !== "object" || body === null) return null;
  const places = (body as { selectedPlaces?: unknown }).selectedPlaces;
  if (places === undefined) return [];
  if (!Array.isArray(places) || places.length > MAX_SELECTED_PLACES) return null;
  const result: string[] = [];
  for (const p of places) {
    if (typeof p !== "string") return null;
    const name = p.trim();
    if (name.length === 0 || name.length > MAX_PLACE_LENGTH) return null;
    if (!result.includes(name)) result.push(name);
  }
  return result;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID.test(value);
}

// 画面から AI に伝える、開いている旅行。planId は地図に出しているプラン（なければ null）。
// 名前や中身は送らず、サーバーが id から読み直す
export type OpenTripRequest = Exclude<OpenTrip, { kind: "trip" }> | { kind: "trip"; tripId: string; planId: string | null };

// 開いている旅行を確かめる。送られていなければ「なし」。形がおかしければ null
export function parseOpenTrip(body: unknown): OpenTripRequest | null {
  if (typeof body !== "object" || body === null) return null;
  const open = (body as { openTrip?: unknown }).openTrip;
  if (open === undefined) return { kind: "none" };
  if (typeof open !== "object" || open === null) return null;
  const { kind, tripId, planId } = open as Record<string, unknown>;
  if (kind === "none" || kind === "draft") return { kind };
  if (kind !== "trip" || !isUuid(tripId)) return null;
  if (planId !== null && !isUuid(planId)) return null;
  return { kind, tripId, planId };
}

export function encodeChatEvent(event: ChatEvent): string {
  return JSON.stringify(event) + "\n";
}

// サーバーから届く NDJSON を、出来事 1 つずつに分けて返す。
// 届く断片は行の途中で切れていることがあるので、改行が来るまでためておく。
export async function* readChatEvents(body: ReadableStream<Uint8Array>): AsyncGenerator<ChatEvent> {
  const reader = body.getReader();
  const decoder = new TextDecoder(); // stream: true で、文字の途中で切れた分は次に回す
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let newline: number;
    while ((newline = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, newline).trim();
      buffer = buffer.slice(newline + 1);
      if (line) yield JSON.parse(line) as ChatEvent;
    }
  }
  const rest = buffer.trim();
  if (rest) yield JSON.parse(rest) as ChatEvent;
}
