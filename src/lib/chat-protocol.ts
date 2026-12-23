// チャットパネル（ブラウザ）と /api/chat（サーバー）のやり取りの形。両方から使う。
//
// ブラウザは、それまでの会話（文字だけ）を送る。サーバーは、返答を少しずつ
// 1 行 1 つの JSON（NDJSON）で返す。音声に切り替えても、この形はそのまま使う。

export type ChatMessage = { role: "user" | "assistant"; content: string };

export type ChatEvent =
  | { type: "text"; text: string } // 返答の文字の断片
  | { type: "tool"; name: string } // データを調べ始めた（画面に「調べています」と出す）
  | { type: "done" }
  | { type: "error"; message: string };

export const MAX_MESSAGES = 40;
export const MAX_MESSAGE_LENGTH = 4000;

// 送られてきた会話を確かめる。形がおかしければ null。
// user から始まり、user と assistant が交互に並び、user で終わること。
export function parseChatRequest(body: unknown): ChatMessage[] | null {
  if (typeof body !== "object" || body === null) return null;
  const messages = (body as { messages?: unknown }).messages;
  if (!Array.isArray(messages) || messages.length === 0 || messages.length > MAX_MESSAGES) return null;

  const result: ChatMessage[] = [];
  for (const [i, m] of messages.entries()) {
    if (typeof m !== "object" || m === null) return null;
    const { role, content } = m as { role?: unknown; content?: unknown };
    const expected = i % 2 === 0 ? "user" : "assistant";
    if (role !== expected) return null;
    if (typeof content !== "string") return null;
    const text = content.trim();
    if (text.length === 0 || text.length > MAX_MESSAGE_LENGTH) return null;
    result.push({ role: expected, content: text });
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
