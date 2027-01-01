"use client";

import { useChat } from "../chat";
import { ChatInput, ChatLog, MicButton, ResetChatButton, SpeakerButton, TopicBar } from "../chat-content";
import { VoiceLogView } from "../voice-log-view";

// AI パネル: 画面の右に開く、AI との会話を入れる枠。上から、パネルの見出し・話題欄・会話欄・入力欄が並ぶ。
// 中身は chat-content.tsx、会話と声の処理は chat.tsx。
// 閉じている間も置いておき、フェードイン・フェードアウトで出入りさせる。下端は Google マップの操作ボタンに重ならない位置
export function AiPanel() {
  const { open, voiceSupported } = useChat();
  return (
    <aside
      aria-label="AI との会話"
      aria-hidden={!open}
      inert={!open}
      className={`fixed top-20 right-4 bottom-[175px] z-30 flex w-[calc(100%-2rem)] max-w-md flex-col overflow-hidden rounded-xl border border-zinc-400 bg-white text-zinc-900 shadow-2xl transition-opacity duration-300 ease-in-out dark:border-zinc-500 dark:bg-zinc-950 dark:text-zinc-100 ${
        open ? "opacity-100" : "pointer-events-none opacity-0"
      }`}
    >
      <header className="flex items-center justify-between gap-2 border-b border-zinc-200 px-4 py-3 dark:border-zinc-800">
        <h2 className="text-sm font-bold">AI チャット</h2>
        <div className="flex items-center gap-2">
          {voiceSupported && (
            <>
              <MicButton />
              <SpeakerButton />
            </>
          )}
          <ResetChatButton />
        </div>
      </header>

      <TopicBar />
      <ChatLog />
      <VoiceLogView />
      <ChatInput />
    </aside>
  );
}
