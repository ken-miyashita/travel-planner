"use client";

import { Fragment, useEffect, useRef, type FormEvent, type KeyboardEvent } from "react";
import { chatInputAction } from "@/lib/chat-input";
import type { ChatNote } from "@/lib/chat-notes";
import { useChat, type ChatStatus } from "./chat";
import { HearingBubble, MessageBubble } from "./message-bubble";
import { ChatWidgetView, SampleConversation } from "./plan-chat-widgets";
import { usePlans } from "./plans";
import { useSelectedPlaces } from "./selected-places";

// AI との会話の中身。部品の呼び名は docs/ui-components.md の「AI パネル」に合わせる。
// 枠と並べ方は持たない（パソコンは map-desktop/ai-panel.tsx、スマホは map-phone/ai-sheet.tsx）。会話の処理は chat.tsx。

// AI チャットボタン: 会話の画面を開く・閉じる。スマホでは、開いている間は出さない（AI シートに、タブと閉じるボタンがある）
export function AiChatButton() {
  const { open, toggleOpen } = useChat();
  return (
    <button
      type="button"
      onClick={toggleOpen}
      aria-expanded={open}
      className={`fixed top-4 right-4 z-40 rounded-full bg-foreground px-5 py-3 text-sm font-medium text-background shadow-lg${open ? " narrow:hidden" : ""}`}
    >
      AI チャット
    </button>
  );
}

// マイクボタン: 聞き取りのオン・オフ
export function MicButton() {
  const { voiceOn, toggleVoice, listening } = useChat();
  return (
    <button
      type="button"
      onClick={toggleVoice}
      aria-pressed={voiceOn}
      aria-label={voiceOn ? "マイク オン" : "マイク オフ"}
      title={voiceOn ? "マイク オン" : "マイク オフ"}
      className={`relative flex h-7 w-7 narrow:h-11 narrow:w-11 narrow:flex-none items-center justify-center rounded-full ${
        voiceOn
          ? "bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300"
          : "text-zinc-500 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
      }`}
    >
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <rect x="9" y="3" width="6" height="11" rx="3" />
        <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
        {!voiceOn && <path d="M4 4l16 16" />}
      </svg>
      {listening && <span aria-hidden className="absolute top-0.5 right-0.5 h-1.5 w-1.5 animate-pulse rounded-full bg-red-600" />}
    </button>
  );
}

// スピーカーボタン: 読み上げのオン・オフ
export function SpeakerButton() {
  const { speakerOn, toggleSpeaker } = useChat();
  return (
    <button
      type="button"
      onClick={toggleSpeaker}
      aria-pressed={speakerOn}
      aria-label={speakerOn ? "スピーカー オン" : "スピーカー オフ"}
      title={speakerOn ? "スピーカー オン" : "スピーカー オフ"}
      className={`flex h-7 w-7 narrow:h-11 narrow:w-11 narrow:flex-none items-center justify-center rounded-full ${
        speakerOn
          ? "bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300"
          : "text-zinc-500 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
      }`}
    >
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M4 9v6h4l5 4V5L8 9H4z" />
        {speakerOn ? <path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12" /> : <path d="M17 9l5 6M22 9l-5 6" />}
      </svg>
    </button>
  );
}

// 最初からボタン: 会話を消す。旅行は開いたまま
export function ResetChatButton() {
  const { reset } = useChat();
  return (
    <button
      type="button"
      onClick={reset}
      aria-label="最初から"
      title="最初から"
      className="flex h-7 w-7 narrow:h-11 narrow:w-11 narrow:flex-none items-center justify-center rounded-full text-zinc-500 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
    >
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M3 12a9 9 0 1 0 3-6.7" />
        <path d="M3 4v5h5" />
      </svg>
    </button>
  );
}

// 話題欄: 地図で選んだ場所を並べる。押すと話題から外す
export function TopicBar() {
  const { selectedIds: places, toggle } = useSelectedPlaces();
  return (
    <div className="border-b border-zinc-200 px-4 py-2 text-xs narrow:min-w-0 narrow:flex-1 narrow:overflow-x-auto narrow:border-b-0 narrow:py-1 dark:border-zinc-800">
      {places.length === 0 ? (
        <p className="text-zinc-500">地図のピンを押して選ぶと、その場所を話題にできます</p>
      ) : (
        <div className="flex flex-wrap items-center gap-1.5 narrow:flex-nowrap">
          <span className="flex-none text-zinc-500">話題:</span>
          {places.map((place) => (
            <button
              key={place}
              type="button"
              onClick={() => toggle(place)}
              title="話題から外す"
              className="narrow:min-h-9 narrow:flex-none narrow:px-3 rounded-full bg-red-50 px-2 py-0.5 text-red-700 hover:bg-red-100 dark:bg-red-950 dark:text-red-300"
            >
              {place} ×
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// 会話欄: AI との会話が流れる欄
export function ChatLog() {
  const { messages, notes, turn, status, error, heard, hearing, voiceSupported, voiceOn, sendPick, silence } = useChat();
  const { sample } = usePlans();
  const { selectedIds: selectedPlaces } = useSelectedPlaces();
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: "end" });
  }, [messages, turn, status, error, heard, hearing]);

  // 会話の終わりを見ているときに、欄の高さが変わっても（スマホのシートの大きさやキーボード）、終わりを見せたままにする
  const logRef = useRef<HTMLDivElement>(null);
  const atEndRef = useRef(true);
  const heightRef = useRef(0);
  useEffect(() => {
    const el = logRef.current;
    if (!el) return;
    const observer = new ResizeObserver(() => {
      heightRef.current = el.clientHeight;
      if (atEndRef.current) el.scrollTop = el.scrollHeight;
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // カードを選べるのは、一番新しい返答のものだけ。返答の途中や、そのあとで旅行を閉じた・変えたときは選べない
  const pickableIndex = turn !== null || notes.some((n) => n.at === messages.length) ? -1 : messages.length - 1;

  return (
    <div
      ref={logRef}
      onScroll={(e) => {
        const el = e.currentTarget;
        if (el.clientHeight !== heightRef.current) return; // 高さが変わっている途中。上の ResizeObserver が合わせる
        atEndRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 24;
      }}
      // カード・比較表・旅行一覧の、どのボタンでも同じように知らせる
      onClickCapture={(e) => {
        if (e.target instanceof Element && e.target.closest("button")) silence();
      }}
      className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-4 py-4 text-sm leading-relaxed"
    >
      <SampleConversation />
      {messages.length === 0 && notes.length === 0 && !turn && !heard && !hearing && !sample && (
        <p className="text-zinc-500">
          {selectedPlaces.length > 0
            ? `${(voiceOn && voiceSupported) ? "話しかけて" : "聞いて"}みてください。例: 「この${selectedPlaces.length === 1 ? "場所" : ` ${selectedPlaces.length} か所`}の見どころは？」「どう回るといい？」`
            : `保存した場所について${(voiceOn && voiceSupported) ? "話しかけて" : "聞いて"}みてください。例: 「京都で保存した場所はどこ？」「前に作った旅行を見せて」`}
        </p>
      )}
      {!voiceSupported && (
        <p className="text-xs text-zinc-500">このブラウザでは声のやり取りを使えません。Chrome で開いてください。</p>
      )}
      {messages.map((m, i) => (
        <Fragment key={i}>
          <ChatNotes notes={notes} at={i} />
          <MessageBubble role={m.role} text={m.content} />
          {m.widgets?.map((w, j) => (
            <ChatWidgetView key={j} widget={w} onPick={i === pickableIndex ? sendPick : undefined} />
          ))}
        </Fragment>
      ))}
      <ChatNotes notes={notes} at={messages.length} />
      {turn && <MessageBubble role="user" text={turn.user} />}
      {turn?.reply && <MessageBubble role="assistant" text={turn.reply} />}
      {turn?.widgets.map((w, j) => <ChatWidgetView key={j} widget={w} />)}
      {status !== "idle" && <p className="text-xs text-zinc-500">{STATUS_TEXT[status]}</p>}
      {heard && <MessageBubble role="user" text={heard} draft />}
      {hearing && <HearingBubble />}
      {error && <p className="text-xs text-red-600 dark:text-red-400">{error}</p>}
      <div ref={bottomRef} />
    </div>
  );
}

const STATUS_TEXT: Record<Exclude<ChatStatus, "idle">, string> = {
  waiting: "考えています…",
  tool: "保存したデータを調べています…",
  planning_tool: "プランを作っています…",
};

// 旅行を開いた・閉じたの区切りと、「新規の旅行」の最初の言葉（決まりは lib/chat-notes.ts）
function ChatNotes({ notes, at }: { notes: ChatNote[]; at: number }) {
  return notes
    .filter((n) => n.at === at)
    .map((n) => (n.kind === "greeting" ? <MessageBubble key={n.kind} role="assistant" text={n.text} /> : <ChatDivider key={n.kind} text={n.text} />));
}

function ChatDivider({ text }: { text: string }) {
  return <p className="border-t border-zinc-200 pt-2 text-center text-xs text-zinc-500 dark:border-zinc-800">{text}</p>;
}

// 入力欄: 文字を打って送る。AI が答えている間と、読み上げが終わるまでは「止める」（決まりは lib/chat-input.ts）
export function ChatInput() {
  const { input, setInput, sendInput, turn, speaking, interrupt, voiceOn, voiceSupported } = useChat();

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    sendInput();
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    // Enter で送る。Shift+Enter は改行。日本語の変換中の Enter では送らない
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      sendInput();
    }
  }

  return (
    <form onSubmit={onSubmit} className="flex gap-2 border-t border-zinc-200 p-3 dark:border-zinc-800">
      <textarea
        value={input}
        onChange={(e) => setInput(e.target.value)}
        onKeyDown={onKeyDown}
        rows={2}
        placeholder={(voiceOn && voiceSupported) ? "話しかけるか、ここに書く（Enter で送信）" : "話しかける（Enter で送信）"}
        className="flex-1 resize-none rounded-lg border border-zinc-300 bg-transparent px-3 py-2 text-sm narrow:min-w-0 narrow:text-base dark:border-zinc-700"
      />
      {chatInputAction({ replying: turn !== null, speaking, input }) === "stop" ? (
        <button
          type="button"
          onClick={interrupt}
          className="narrow:min-h-11 self-end rounded-full border border-zinc-300 px-4 py-2 text-sm font-medium dark:border-zinc-700"
        >
          止める
        </button>
      ) : (
        <button
          type="submit"
          disabled={!input.trim()}
          className="narrow:min-h-11 self-end rounded-full bg-foreground px-4 py-2 text-sm font-medium text-background disabled:opacity-40"
        >
          送信
        </button>
      )}
    </form>
  );
}
