import type Anthropic from "@anthropic-ai/sdk";
import { MAX_TOOL_CALLS_PER_TURN, MAX_TOOL_INPUT_LENGTH, trimToolRecords, truncateToolResult, type ChatMessage, type ToolCallRecord } from "./chat-protocol";

// 画面の会話（文字＋調べた記録）と、Claude API に渡す会話（ツールの呼び出しと結果のブロック）を行き来する。

type ApiMessage = Anthropic.Beta.Messages.BetaMessageParam;

// 画面の会話を、Claude API に渡す形に組み直す。
// 調べた記録のある答えは「ツールの呼び出し → その結果 → 答えの文」の 3 つに分ける。
// AI から見ると、前の回に自分が調べて、その結果を見て答えたことが分かる。
export function toApiMessages(messages: ChatMessage[]): ApiMessage[] {
  const out: ApiMessage[] = [];
  for (const m of trimToolRecords(messages)) {
    if (m.role === "user" || !m.tools?.length) {
      out.push({ role: m.role, content: m.content });
      continue;
    }
    out.push({
      role: "assistant",
      content: m.tools.map((c) => ({ type: "tool_use" as const, id: c.id, name: c.name, input: c.input })),
    });
    out.push({
      role: "user",
      content: m.tools.map((c) => ({ type: "tool_result" as const, tool_use_id: c.id, content: c.result })),
    });
    out.push({ role: "assistant", content: m.content });
  }
  return out;
}

function resultText(content: unknown): string {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content
      .flatMap((b) => (typeof b === "object" && b !== null && (b as { type?: unknown }).type === "text" ? [String((b as { text?: unknown }).text ?? "")] : []))
      .join("");
  }
  return "";
}

// Tool Runner が進めた会話から、この回に調べた記録（呼び出しと、その結果）を取り出す。
// 結果が見つからない呼び出し（途中で止まったものなど）は含めない。
// 送り直せる数（MAX_TOOL_CALLS_PER_TURN）を超えたら、後ろ（新しいほう）を残す。プラン作りでは 1 回に何度も呼ぶことがある
export function extractToolCalls(messages: ApiMessage[]): ToolCallRecord[] {
  const calls = new Map<string, { name: string; input: Record<string, unknown> }>();
  const results = new Map<string, string>();
  for (const m of messages) {
    if (!Array.isArray(m.content)) continue;
    for (const block of m.content) {
      if (m.role === "assistant" && block.type === "tool_use") {
        const input = typeof block.input === "object" && block.input !== null ? (block.input as Record<string, unknown>) : {};
        calls.set(block.id, { name: block.name, input });
      } else if (m.role === "user" && block.type === "tool_result") {
        results.set(block.tool_use_id, resultText(block.content));
      }
    }
  }
  const out: ToolCallRecord[] = [];
  for (const [id, call] of calls) {
    const result = results.get(id);
    if (result === undefined) continue;
    out.push({ id, name: call.name, input: shrinkToolInput(call.input), result: truncateToolResult(result) });
  }
  return out.slice(-MAX_TOOL_CALLS_PER_TURN);
}

// 呼び出しの入力が長すぎるときは、中身を省いた印に置き換える（記録として送り直せる大きさにする）。
// プランを保存するツールの入力（日ごとの予定）は長くなりやすい。保存した中身は結果の側に要約が残る
export function shrinkToolInput(input: Record<string, unknown>): Record<string, unknown> {
  return JSON.stringify(input).length <= MAX_TOOL_INPUT_LENGTH ? input : { omitted: "入力が長いので省略" };
}
