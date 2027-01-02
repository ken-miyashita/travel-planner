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

// 聞き取り中の印: 声を録音している間と、文字になるのを待っている間、自分の発言の位置に出す、動く 3 つの点
export function HearingBubble() {
  return (
    <div className="flex justify-end">
      <p role="status" aria-label="聞き取っています" className="flex items-center gap-1 rounded-2xl border border-dashed border-zinc-400 px-3 py-3">
        {[0, 150, 300].map((delay) => (
          <span
            key={delay}
            aria-hidden
            className="h-1.5 w-1.5 animate-bounce rounded-full bg-zinc-500 motion-reduce:animate-none"
            style={{ animationDelay: `${delay}ms` }}
          />
        ))}
      </p>
    </div>
  );
}
