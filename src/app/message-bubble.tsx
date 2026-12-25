import type { ChatMessage } from "@/lib/chat-protocol";

// 発言: 会話欄の中の 1 つ 1 つ。draft は話している途中の文字起こし
export function MessageBubble({ role, text, draft = false }: { role: ChatMessage["role"]; text: string; draft?: boolean }) {
  return (
    <div className={role === "user" ? "flex justify-end" : "flex justify-start"}>
      <p
        className={`max-w-[85%] whitespace-pre-wrap rounded-2xl px-3 py-2 ${
          draft
            ? "border border-dashed border-zinc-400 text-zinc-500"
            : role === "user"
              ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
              : "bg-zinc-100 dark:bg-zinc-800"
        }`}
      >
        {text}
      </p>
    </div>
  );
}
