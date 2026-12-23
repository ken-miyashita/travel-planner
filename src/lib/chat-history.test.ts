import { describe, expect, it } from "vitest";
import { extractToolCalls, toApiMessages } from "./chat-history";
import type { ChatMessage, ToolCallRecord } from "./chat-protocol";

const call: ToolCallRecord = {
  id: "toolu_1",
  name: "search_pages",
  input: { query: "京都" },
  result: '{"total":1,"pages":[{"title":"清水寺"}]}',
};

describe("toApiMessages", () => {
  it("調べた記録のない会話は、そのまま渡す", () => {
    const messages: ChatMessage[] = [
      { role: "user", content: "こんにちは" },
      { role: "assistant", content: "こんにちは。" },
      { role: "user", content: "京都は？" },
    ];

    expect(toApiMessages(messages)).toEqual(messages);
  });

  it("調べた記録のある答えは、ツールの呼び出し・結果・答えの文に分ける", () => {
    const messages: ChatMessage[] = [
      { role: "user", content: "京都で保存した場所は？" },
      { role: "assistant", content: "清水寺です。", tools: [call] },
      { role: "user", content: "そこの見どころは？" },
    ];

    expect(toApiMessages(messages)).toEqual([
      { role: "user", content: "京都で保存した場所は？" },
      { role: "assistant", content: [{ type: "tool_use", id: "toolu_1", name: "search_pages", input: { query: "京都" } }] },
      { role: "user", content: [{ type: "tool_result", tool_use_id: "toolu_1", content: call.result }] },
      { role: "assistant", content: "清水寺です。" },
      { role: "user", content: "そこの見どころは？" },
    ]);
  });

  it("古い答えの記録は渡さない（直近 6 回分だけ）", () => {
    const messages: ChatMessage[] = [];
    for (let i = 0; i < 8; i++) {
      messages.push({ role: "user", content: `質問${i}` });
      messages.push({ role: "assistant", content: `答え${i}`, tools: [{ ...call, id: `toolu_${i}` }] });
    }
    messages.push({ role: "user", content: "最後" });

    const ids = toApiMessages(messages).flatMap((m) =>
      Array.isArray(m.content) ? m.content.flatMap((b) => (b.type === "tool_use" ? [b.id] : [])) : [],
    );

    expect(ids).toEqual(["toolu_2", "toolu_3", "toolu_4", "toolu_5", "toolu_6", "toolu_7"]);
  });
});

describe("extractToolCalls", () => {
  it("呼び出しと結果を組にして取り出す", () => {
    expect(
      extractToolCalls([
        {
          role: "assistant",
          content: [
            { type: "text", text: "調べますね。" },
            { type: "tool_use", id: "toolu_1", name: "search_pages", input: { query: "京都" } },
          ],
        },
        { role: "user", content: [{ type: "tool_result", tool_use_id: "toolu_1", content: call.result }] },
        { role: "assistant", content: [{ type: "text", text: "清水寺です。" }] },
      ]),
    ).toEqual([call]);
  });

  it("結果が文字のブロックの配列でも、文字をつなげて取り出す", () => {
    const [out] = extractToolCalls([
      { role: "assistant", content: [{ type: "tool_use", id: "toolu_1", name: "count_pages", input: { by: "tag" } }] },
      {
        role: "user",
        content: [
          {
            type: "tool_result",
            tool_use_id: "toolu_1",
            content: [
              { type: "text", text: "a" },
              { type: "text", text: "b" },
            ],
          },
        ],
      },
    ]);

    expect(out.result).toBe("ab");
  });

  it("結果のない呼び出しは含めず、長すぎる結果は切り詰める", () => {
    const out = extractToolCalls([
      {
        role: "assistant",
        content: [
          { type: "tool_use", id: "toolu_1", name: "search_pages", input: { query: "a" } },
          { type: "tool_use", id: "toolu_2", name: "search_pages", input: { query: "b" } },
        ],
      },
      { role: "user", content: [{ type: "tool_result", tool_use_id: "toolu_1", content: "x".repeat(5000) }] },
    ]);

    expect(out.map((c) => c.id)).toEqual(["toolu_1"]);
    expect(out[0].result.length).toBe(4000);
    expect(out[0].result.endsWith("…（長いので省略）")).toBe(true);
  });
});
