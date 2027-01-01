"use client";

import { useChat } from "../chat";
import { ChatInput, ChatLog, MicButton, ResetChatButton, SpeakerButton, TopicBar } from "../chat-content";
import { VoiceLogView } from "../voice-log-view";

// AI シート: 下のシートに入れる、AI との会話。上から、話題欄とボタン・会話欄・入力欄が並ぶ。
// 見出しは出さない（「AI」タブが兼ねる）。中身は chat-content.tsx、会話と声の処理は chat.tsx。
// ほかのタブを見ている間は描かないが、会話も声も chat.tsx にあるので続く
export function AiSheet({ compact }: { compact: boolean }) {
  const { voiceSupported } = useChat();
  return (
    <>
      {!compact && (
        <div className="flex flex-none items-center border-b border-zinc-200 pr-2 dark:border-zinc-800">
          <TopicBar />
          {voiceSupported && (
            <>
              <MicButton />
              <SpeakerButton />
            </>
          )}
          <ResetChatButton />
        </div>
      )}
      <ChatLog />
      <VoiceLogView />
      <ChatInput />
    </>
  );
}

// AI シートを閉じるボタン: マイクと読み上げも止まる。会話は残る
export function CloseAiSheetButton() {
  const { toggleOpen } = useChat();
  return (
    <button
      type="button"
      onClick={toggleOpen}
      aria-label="AI シートを閉じる"
      className="flex h-11 w-11 flex-none items-center justify-center rounded-full text-zinc-500 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
    >
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden>
        <path d="M5 5l14 14M19 5L5 19" />
      </svg>
    </button>
  );
}

// 「AI」タブに出す赤い印: ほかのタブを見ている間も、マイクが聞いていると分かるように
export function MicOnMark() {
  const { voiceOn, voiceSupported } = useChat();
  if (!voiceOn || !voiceSupported) return null;
  return <span role="img" aria-label="マイク オン" className="ml-1.5 inline-block h-2 w-2 rounded-full bg-red-600 align-middle" />;
}
