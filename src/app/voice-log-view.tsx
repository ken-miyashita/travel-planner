"use client";

import { useState, useSyncExternalStore } from "react";
import { getEmptyVoiceLog, getVoiceLog, isVoiceLogEnabled, subscribeVoiceLog } from "@/lib/voice/voice-log";

// 音声の記録: 聞き取りと読み上げの調査用（Issue #149）。プレビュー版でだけ出す。新しいものが上
export function VoiceLogView() {
  const enabled = useSyncExternalStore(subscribeVoiceLog, isVoiceLogEnabled, () => false);
  const lines = useSyncExternalStore(subscribeVoiceLog, getVoiceLog, getEmptyVoiceLog);
  const [copied, setCopied] = useState<"ok" | "failed" | null>(null);
  if (!enabled) return null;

  function copy() {
    navigator.clipboard.writeText(lines.join("\n")).then(
      () => setCopied("ok"),
      () => setCopied("failed"),
    );
  }

  return (
    <div className="flex-none border-t border-zinc-200 px-4 py-2 text-xs dark:border-zinc-800">
      <div className="flex items-center justify-between">
        <span className="font-medium">音声の記録（調査用）</span>
        <button type="button" onClick={copy} className="rounded border border-zinc-300 px-2 py-1 dark:border-zinc-700">
          {copied === "ok" ? "コピーしました" : copied === "failed" ? "コピーできませんでした" : "コピー"}
        </button>
      </div>
      <pre className="mt-1 h-24 overflow-y-auto whitespace-pre-wrap select-text">{[...lines].reverse().join("\n")}</pre>
    </div>
  );
}
