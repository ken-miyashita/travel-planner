import type Anthropic from "@anthropic-ai/sdk";
import { trimToolRecords, truncateToolResult, type ChatMessage, type ToolCallRecord } from "./chat-protocol";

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
    out.push({ id, name: call.name, input: call.input, result: truncateToolResult(result) });
  }
  return out;
}
