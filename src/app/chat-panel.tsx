"use client";

import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { readChatEvents, type ChatMessage } from "@/lib/chat-protocol";

// 「AI と話す」ボタンと、右側に開くチャットパネル（docs/plan-develop-voice.md の段階 1）。
// 地図の画面とは切り離した 1 つの部品にして、会話の状態もこの中に持つ。
// ほかの画面にも出すときは、layout.tsx に移す。
// 段階 1 は文字入力。段階 2 で、音声認識と読み上げをこの部品に足す。

type Status = "idle" | "waiting" | "tool";

export function ChatPanel() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [reply, setReply] = useState(""); // 返答の途中
  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState<string | null>(null);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const runRef = useRef(0); // 「最初から」で前の返答を捨てるための番号
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: "end" });
  }, [messages, reply, status, error]);

  // パネルを閉じたら、返答の途中でも止める
  useEffect(() => {
    if (!open) abortRef.current?.abort();
  }, [open]);

  async function send(text: string) {
    const content = text.trim();
    if (!content || sending) return;
    const history: ChatMessage[] = [...messages, { role: "user", content }];
    setMessages(history);
    setInput("");
    setReply("");
    setError(null);
    setStatus("waiting");
    setSending(true);

    const controller = new AbortController();
    abortRef.current = controller;
    const run = ++runRef.current;
    let answer = "";
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ messages: history }),
        signal: controller.signal,
      });
      if (!res.ok || !res.body) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(body?.error ?? `返答を受け取れませんでした（${res.status}）`);
      }
      for await (const event of readChatEvents(res.body)) {
        if (event.type === "text") {
          answer += event.text;
          setReply(answer);
          setStatus("idle");
        } else if (event.type === "tool") {
          setStatus("tool");
        } else if (event.type === "error") {
          setError(event.message);
        }
      }
    } catch (e) {
      if (!controller.signal.aborted) setError(e instanceof Error ? e.message : String(e));
    }

    abortRef.current = null;
    setSending(false);
    setStatus("idle");
    if (run !== runRef.current) return; // 「最初から」を押した後なので、何も残さない
    setReply("");
    const finalAnswer = answer.trim();
    if (finalAnswer) {
      setMessages([...history, { role: "assistant", content: finalAnswer }]);
    } else {
      // 返答がなかったときは、送った言葉を入力欄に戻す（会話は user と assistant が交互でないといけない）
      setMessages(messages);
      setInput(content);
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    void send(input);
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    // Enter で送る。Shift+Enter は改行。日本語の変換中の Enter では送らない
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void send(input);
    }
  }

  function reset() {
    runRef.current += 1;
    abortRef.current?.abort();
    setMessages([]);
    setReply("");
    setError(null);
    setInput("");
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="rounded-full bg-white/90 px-5 py-2 text-sm font-medium text-zinc-800 shadow-lg dark:bg-zinc-900/90 dark:text-zinc-200"
      >
        AI と話す
      </button>

      {open && (
        <aside
          aria-label="AI との会話"
          className="fixed inset-y-0 right-0 z-30 flex w-full max-w-md flex-col border-l border-zinc-200 bg-white text-zinc-900 shadow-2xl dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
        >
          <header className="flex items-center justify-between border-b border-zinc-200 px-4 py-3 dark:border-zinc-800">
            <h2 className="text-sm font-bold">AI と話す</h2>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={reset}
                className="rounded-full px-3 py-1 text-xs text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
              >
                最初から
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-full px-3 py-1 text-xs text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
              >
                閉じる
              </button>
            </div>
          </header>

          <div className="flex-1 space-y-3 overflow-y-auto px-4 py-4 text-sm leading-relaxed">
            {messages.length === 0 && !reply && (
              <p className="text-zinc-500">
                保存した場所について聞いてみてください。例: 「京都で保存した場所はどこ？」「タグで多いのは？」
              </p>
            )}
            {messages.map((m, i) => (
              <Bubble key={i} role={m.role} text={m.content} />
            ))}
            {reply && <Bubble role="assistant" text={reply} />}
            {status !== "idle" && (
              <p className="text-xs text-zinc-500">{status === "tool" ? "保存したデータを調べています…" : "考えています…"}</p>
            )}
            {error && <p className="text-xs text-red-600 dark:text-red-400">{error}</p>}
            <div ref={bottomRef} />
          </div>

          <form onSubmit={onSubmit} className="flex gap-2 border-t border-zinc-200 p-3 dark:border-zinc-800">
            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={onKeyDown}
              rows={2}
              placeholder="話しかける（Enter で送信）"
              className="flex-1 resize-none rounded-lg border border-zinc-300 bg-transparent px-3 py-2 text-sm dark:border-zinc-700"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              className="self-end rounded-full bg-foreground px-4 py-2 text-sm font-medium text-background disabled:opacity-40"
            >
              送信
            </button>
          </form>
        </aside>
      )}
    </>
  );
}

function Bubble({ role, text }: { role: ChatMessage["role"]; text: string }) {
  return (
    <div className={role === "user" ? "flex justify-end" : "flex justify-start"}>
      <p
        className={`max-w-[85%] whitespace-pre-wrap rounded-2xl px-3 py-2 ${
          role === "user" ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900" : "bg-zinc-100 dark:bg-zinc-800"
        }`}
      >
        {text}
      </p>
    </div>
  );
}
