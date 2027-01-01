"use client";

import { createContext, useContext, useEffect, useEffectEvent, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { CLOSED_TEXT, addChatNote, newTripGreeting, type ChatNote } from "@/lib/chat-notes";
import { MAX_MESSAGE_LENGTH, readChatEvents, trimToolRecords, type ChatMessage, type OpenTripRequest, type ToolCallRecord } from "@/lib/chat-protocol";
import { PLANNING_TOOL_NAMES, isPlanEvent, type ChatWidget } from "@/lib/plan-events";
import { createBrowserRecognizer, isBrowserVoiceSupported } from "@/lib/voice/browser";
import { isAppleTouchDevice } from "@/lib/voice/device";
import { createAudioElementPlayer, createGoogleSpeaker, fetchTtsAudio, unlockAudio } from "@/lib/voice/google";
import { DEFAULT_CHARS_PER_SEC, findPlaceMentions, highlightWindows, updateCharsPerSec } from "@/lib/voice/mentions";
import { takeSentences } from "@/lib/voice/sentences";
import { createMicrophoneProbe } from "@/lib/voice/microphone-probe";
import type { Recognizer, RecognizerHandlers, Speaker } from "@/lib/voice/types";
import type { VoiceActivity } from "@/lib/voice/voice-activity";
import { isVoiceLogEnabled, logVoice } from "@/lib/voice/voice-log";
import { usePlans } from "./plans";
import { useSelectedPlaces } from "./selected-places";

// AI との会話と、声のやり取りの処理。画面の見た目は持たない（中身は chat-content.tsx、枠は map-desktop/ai-panel.tsx と map-phone/ai-sheet.tsx）。
// 会話や入力中の文字が、AI パネルの置き方が変わっても消えないよう、枠の外の共通の親に 1 つだけ置く。
// 2 つ置くと、マイクも二重に動く。
//
// 声のやり取り（docs/plan-develop-voice.md の段階 2）: パネルを開くとマイクがつく。話した途中の文字を会話欄に出し、
// 少し黙ったら送る。返答は文ができたところから読み上げる。読み上げ中に話しかけると止まる。
// 音声認識と読み上げは lib/voice/types.ts の入口だけを使うので、段階 3 で中身を替えられる。
//
// 地図で選んでいる地点（段階 4）は、話しかけるたびに一緒に送り、会話の話題にする。
// 読み上げる文に地図のピンの地名があれば、言う 0.5 秒前から言い終えた 2 秒後まで、そのピンを目立たせる。
//
// 読み上げは Google の声（Chirp 3: HD、段階 3）。音声を受け取れなかった文は飛ばして、知らせる。
//
// プラン作り（docs/plan-develop-interactive-planning.md の段階 3）: AI のツールが送ってくる出来事のうち、
// 旅行とプランの変更は PlansProvider に渡し（プランカードと地図の経路が変わる）、
// 会話欄の部品（交通案カード・比較表・旅行一覧）は、その回の AI の返答に付けて、返答のすぐ下に出す。

export type ChatStatus = "idle" | "waiting" | "tool" | "planning_tool";
type Source = "voice" | "text" | "card"; // card は、会話欄のカードを押して選んだとき

// 進行中の 1 往復
type Turn = {
  user: string;
  source: Source;
  answer: string;
  controller: AbortController;
  sentenceBuffer: string; // 読み上げ待ちの、文の途中まで
  toldTool: boolean;
  calls: ToolCallRecord[]; // この回に AI が調べた記録（返答の最後に届く）
  widgets: ChatWidget[]; // この回の返答に付ける、会話欄の部品
  uiChanges: number; // 話しかけたときの getUiChanges()。変わっていたら、画面で別の旅行に変えている
  silent: boolean; // 会話欄のボタンを押したので、残りの返答は読み上げない
  forget: boolean; // この返答の間に旅行を閉じた。終わったら、ここまでの会話を AI に送らないようにする
};

// 返答のない回に部品だけが出たときの、返答の文（会話は user と assistant が交互で、文が空ではいけない）
const WIDGETS_ONLY_REPLY = "画面に出しました。";

// 最後の確定した文字起こしから、これだけ黙ったら話し終わりとみなす
const END_OF_SPEECH_MS = 900;

const noopSubscribe = () => () => {};

type Chat = ReturnType<typeof useChatState>;

const ChatContext = createContext<Chat | null>(null);
const ChatOpenContext = createContext(false);

export function ChatProvider({ children }: { children: ReactNode }) {
  const chat = useChatState();
  return (
    <ChatContext.Provider value={chat}>
      <ChatOpenContext.Provider value={chat.open}>{children}</ChatOpenContext.Provider>
    </ChatContext.Provider>
  );
}

// 会話の画面（AI パネルか AI シート）を開いているか。useChat() だと、返答の文字が届くたびに描き直しになるので、
// 地図のように重い部品では、こちらを使う
export function useChatOpen(): boolean {
  return useContext(ChatOpenContext);
}

export function useChat(): Chat {
  const value = useContext(ChatContext);
  if (!value) throw new Error("ChatProvider の中で使ってください");
  return value;
}

function useChatState() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [turn, setTurn] = useState<{ user: string; reply: string; widgets: ChatWidget[] } | null>(null);
  const [status, setStatus] = useState<ChatStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const [input, setInput] = useState("");
  const [voiceOn, setVoiceOn] = useState(true); // マイク（デフォルトはオン。パネルを閉じても覚えておく）
  const [speakerOn, setSpeakerOn] = useState(true); // 読み上げ（デフォルトはオン）
  const [listening, setListening] = useState(false);
  const [speaking, setSpeaking] = useState(false); // 読み上げ中（音声を待っている間も含む）
  const [heard, setHeard] = useState(""); // 話している途中の文字起こし（確定した分＋途中）

  // 音声の対応は、ブラウザの中でしか分からない（サーバーでの描画では false）
  const voiceSupported = useSyncExternalStore(noopSubscribe, isBrowserVoiceSupported, () => false);
  const { sample, applyEvent, openTrip, shownTrip, shownPlan, closedCount, newTripCount, uiChanges, getUiChanges } = usePlans();
  const {
    selectedIds: selectedPlaces,
    addSelected,
    setHighlightedIds,
    getPlaceNames,
  } = useSelectedPlaces();
  const selectedRef = useRef<string[]>([]);
  useEffect(() => {
    selectedRef.current = selectedPlaces;
  }, [selectedPlaces]);
  // 開いている旅行。話しかけるたびに AI に伝える
  const openTripRef = useRef<OpenTripRequest>({ kind: "none" });
  useEffect(() => {
    if (sample) return; // 見本の旅行は、サーバーにはない
    openTripRef.current = openTrip.kind === "trip" ? { ...openTrip, planId: shownPlan?.id ?? null } : openTrip;
  }, [sample, openTrip, shownPlan]);

  const messagesRef = useRef<ChatMessage[]>([]);
  // ここより前の会話は、画面には残すが、AI には送らない。旅行を閉じたら、AI がその旅行の話を覚えていないようにする
  const memoryStartRef = useRef(0);
  const [notes, setNotes] = useState<ChatNote[]>([]); // 区切りと、「新規の旅行」の最初の言葉
  const turnRef = useRef<Turn | null>(null);
  const carryRef = useRef(""); // 割り込みで返答がなかった話しかけ。次の話しかけとつなげて送る
  const utteranceRef = useRef(""); // 確定したが、まだ送っていない文字起こし
  const interimRef = useRef("");
  const endTimerRef = useRef<number | undefined>(undefined);
  const recognizerRef = useRef<Recognizer | null>(null);
  const speakerRef = useRef<Speaker | null>(null);
  const speakerEnabledRef = useRef(false); // パネルが開いていて、スピーカーがオン
  const charsPerSecRef = useRef(DEFAULT_CHARS_PER_SEC); // 読み上げの速さの見積もり
  const highlightTimersRef = useRef<number[]>([]);
  const highlightCountsRef = useRef(new Map<string, number>()); // 同じ地名の期間が重なっても数えて外す

  function commit(next: ChatMessage[]) {
    messagesRef.current = next;
    setMessages(next);
  }

  // 会話欄の、いまの終わりに出す
  function addNote(kind: ChatNote["kind"], text: string) {
    const at = messagesRef.current.length;
    setNotes((prev) => addChatNote(prev, { at, kind, text }));
  }

  function forgetConversation() {
    memoryStartRef.current = messagesRef.current.length;
    addNote("closed", CLOSED_TEXT);
  }

  function publishHighlights() {
    setHighlightedIds([...highlightCountsRef.current.entries()].filter(([, n]) => n > 0).map(([name]) => name));
  }

  function clearHighlights() {
    highlightTimersRef.current.forEach((id) => window.clearTimeout(id));
    highlightTimersRef.current = [];
    highlightCountsRef.current.clear();
    setHighlightedIds([]);
  }

  // 文を読み始めたときに呼ぶ。地名を言う時刻を見積もって、ピンを目立たせる予定を入れる
  function scheduleHighlights(text: string) {
    const windows = highlightWindows(findPlaceMentions(text, getPlaceNames()), charsPerSecRef.current);
    for (const w of windows) {
      const add = (delta: number) => {
        const counts = highlightCountsRef.current;
        counts.set(w.name, Math.max(0, (counts.get(w.name) ?? 0) + delta));
        publishHighlights();
      };
      highlightTimersRef.current.push(window.setTimeout(() => add(1), w.startMs), window.setTimeout(() => add(-1), w.endMs));
    }
  }

  function speak(text: string) {
    if (!speakerEnabledRef.current || !speakerRef.current) return;
    let startedAt = 0;
    speakerRef.current.speak(text, {
      onStart: () => {
        startedAt = performance.now();
        scheduleHighlights(text);
      },
      onEnd: () => {
        if (startedAt) charsPerSecRef.current = updateCharsPerSec(charsPerSecRef.current, text.length, performance.now() - startedAt);
      },
    });
  }

  // 会話欄のボタンを押すか、人の声がしたら、読み上げをその場で止める。返答の途中なら、文字は続けて出し、残りは読み上げない
  function silence() {
    speakerRef.current?.cancel();
    clearHighlights();
    if (turnRef.current) turnRef.current.silent = true;
  }

  // 聞き取ったが、まだ送っていない言葉を捨てる
  function dropHeard() {
    window.clearTimeout(endTimerRef.current);
    utteranceRef.current = "";
    interimRef.current = "";
    setHeard("");
  }

  // 進行中の返答を止める。届いた分の返答は会話に残し、何も届いていなければ話しかけを次に持ち越す
  function interrupt() {
    speakerRef.current?.cancel();
    clearHighlights();
    const t = turnRef.current;
    if (!t) return;
    turnRef.current = null;
    t.controller.abort();
    const partial = t.answer.trim();
    if (partial || t.widgets.length > 0) {
      commit([...messagesRef.current, { role: "user", content: t.user }, withWidgets({ role: "assistant", content: partial || WIDGETS_ONLY_REPLY }, t.widgets)]);
    } else if (t.source === "voice") {
      carryRef.current = t.user;
    } else if (t.source === "text") {
      setInput(t.user);
    }
    if (t.forget) forgetConversation();
    setTurn(null);
    setStatus("idle");
  }

  // 画面で旅行を閉じた・別の旅行に変えたときは、返答も読み上げも止める。止めた話しかけは、次につなげない
  function stopForUiChange() {
    interrupt();
    carryRef.current = "";
  }

  async function send(text: string, source: Source) {
    interrupt(); // 返答が出終わっていても、読み上げは続いていることがある
    if (source !== "voice") dropHeard();
    if (source === "card") carryRef.current = ""; // 押した内容だけを送る
    const content = [carryRef.current, text.trim()].filter(Boolean).join(" ").slice(0, MAX_MESSAGE_LENGTH);
    carryRef.current = "";
    if (!content) return;

    const t: Turn = {
      user: content,
      source,
      answer: "",
      controller: new AbortController(),
      sentenceBuffer: "",
      toldTool: false,
      calls: [],
      widgets: [],
      uiChanges: getUiChanges(),
      silent: false,
      forget: false,
    };
    turnRef.current = t;
    setTurn({ user: content, reply: "", widgets: [] });
    setError(null);
    setStatus("waiting");
    if (source === "text") setInput("");

    // 調べた記録は、直近の数回分だけを送る（大きくなりすぎないように）。会話欄の部品は画面の中だけのものなので送らない
    const history: ChatMessage[] = trimToolRecords([...messagesRef.current.slice(memoryStartRef.current), { role: "user", content }]).map(withoutWidgets);
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ messages: history, selectedPlaces: selectedRef.current, openTrip: openTripRef.current }),
        signal: t.controller.signal,
      });
      if (!res.ok || !res.body) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(body?.error ?? `返答を受け取れませんでした（${res.status}）`);
      }
      for await (const event of readChatEvents(res.body)) {
        if (turnRef.current !== t) return; // 割り込まれた
        if (getUiChanges() !== t.uiChanges) return stopForUiChange();
        if (event.type === "text") {
          t.answer += event.text;
          setTurn({ user: content, reply: t.answer, widgets: t.widgets });
          setStatus("idle");
          const { sentences, rest } = takeSentences(t.sentenceBuffer + event.text);
          t.sentenceBuffer = rest;
          if (!t.silent) sentences.forEach(speak);
        } else if (isPlanEvent(event)) {
          if (event.type === "widget") {
            t.widgets = [...t.widgets, event.widget];
            setTurn({ user: content, reply: t.answer, widgets: t.widgets });
          }
          // 会話欄の部品も PlansProvider に渡す（宿の候補カードは、地図の宿の候補マークにもなる）
          applyEvent(event);
        } else if (event.type === "tool") {
          setStatus(PLANNING_TOOL_NAMES.has(event.name) ? "planning_tool" : "tool");
          if (!t.answer.trim() && !t.toldTool && !t.silent) {
            t.toldTool = true;
            speak("調べています。");
          }
        } else if (event.type === "show_places") {
          // 探して見つけた場所を、地図で選んだ状態にする（ピンが赤くなり、ポップアップが出る）。地図にない地名は除く
          const onMap = new Set(getPlaceNames());
          addSelected(event.places.filter((p) => onMap.has(p)));
        } else if (event.type === "tools") {
          t.calls = event.calls;
        } else if (event.type === "error") {
          setError(event.message);
        }
      }
    } catch (e) {
      if (turnRef.current !== t) return;
      setError(e instanceof Error ? e.message : String(e));
    }
    if (turnRef.current !== t) return;

    turnRef.current = null;
    if (t.sentenceBuffer.trim() && !t.silent) speak(t.sentenceBuffer.trim());
    const answer = t.answer.trim() || (t.widgets.length > 0 ? WIDGETS_ONLY_REPLY : "");
    if (answer) {
      // 調べた記録は答えと一緒に持っておく。次に話しかけるとき、AI は前に自分が調べたことが分かる
      const reply: ChatMessage = t.calls.length > 0 ? { role: "assistant", content: answer, tools: t.calls } : { role: "assistant", content: answer };
      // 前の回の部品も会話欄に残したいので、送った分（部品を外したもの）ではなく、持っている会話に足す
      commit([...messagesRef.current, { role: "user", content }, withWidgets(reply, t.widgets)]);
    } else if (source === "text") {
      // 返答がなかったときは、送った言葉を入力欄に戻す（会話は user と assistant が交互でないといけない）
      setInput(content);
    }
    if (t.forget) forgetConversation();
    setTurn(null);
    setStatus("idle");
  }

  const seenUiChangesRef = useRef(uiChanges);
  const onUiChange = useEffectEvent(() => {
    stopForUiChange();
    if (shownTrip) addNote("opened", `${shownTrip.name}を開きました`);
  });
  useEffect(() => {
    if (seenUiChangesRef.current === uiChanges) return;
    seenUiChangesRef.current = uiChanges;
    onUiChange();
  }, [uiChanges]);

  // 旅行を閉じたら、それまでの会話を AI に送らない。AI が返答の途中で閉じたときは、その返答が終わってから。
  // 上の「返答を止める」のあとに動くよう、この順に置く
  const seenClosedRef = useRef(closedCount);
  const onClosed = useEffectEvent(() => {
    if (turnRef.current) turnRef.current.forget = true;
    else forgetConversation();
  });
  useEffect(() => {
    if (seenClosedRef.current === closedCount) return;
    seenClosedRef.current = closedCount;
    onClosed();
  }, [closedCount]);

  // ---- 声 ----

  function showHeard() {
    setHeard([utteranceRef.current, interimRef.current].filter(Boolean).join(" "));
  }

  // 人が話し始めたら、読み上げと進行中の返答を止める
  function bargeIn() {
    if (speakerRef.current?.isSpeaking() || turnRef.current) interrupt();
  }

  // このまま黙っていたら、確定した言葉を送る
  function sendSoon() {
    window.clearTimeout(endTimerRef.current);
    endTimerRef.current = window.setTimeout(() => {
      const said = utteranceRef.current;
      utteranceRef.current = "";
      interimRef.current = "";
      setHeard("");
      if (said) void send(said, "voice");
    }, END_OF_SPEECH_MS);
  }

  const onInterim = useEffectEvent((text: string) => {
    const trimmed = text.trim();
    if (trimmed) {
      bargeIn();
      window.clearTimeout(endTimerRef.current); // まだ話している
    } else if (interimRef.current && utteranceRef.current) {
      sendSoon(); // 途中の文字が確定しないまま消えた。止めた送信の予定を入れ直す
    }
    interimRef.current = trimmed;
    showHeard();
  });

  const onFinal = useEffectEvent((text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    bargeIn();
    utteranceRef.current = [utteranceRef.current, trimmed].filter(Boolean).join(" ");
    interimRef.current = "";
    showHeard();
    sendSoon();
  });

  // 読み上げ中の音の変化。人の声でも文字になるとは限らないので、音だけで動く。
  // 間違いでも返答を失わないよう、止めるのは読み上げだけにする。文字が届けば、bargeIn() が返答も止める
  const onVoice = useEffectEvent((activity: VoiceActivity) => {
    if (activity === "voice") silence();
    else speakerRef.current?.setDucked(activity === "start");
  });

  const onRecognizerError = useEffectEvent((message: string) => setError(message));
  const onVoiceStopped = useEffectEvent(() => clearHighlights());
  const onSpeakError = useEffectEvent((e: unknown) => {
    logVoice(`読み上げ: 失敗（${e instanceof Error ? e.message : String(e)}）`);
    setError("読み上げの音声を受け取れなかった文がありました（文字は上に出ています）");
  });

  // スピーカーのオン・オフ。パネルを開いている間だけ読み上げる
  useEffect(() => {
    speakerEnabledRef.current = open && speakerOn;
    if (!open || !speakerOn) return;
    speakerRef.current ??= createGoogleSpeaker({
      fetchAudio: fetchTtsAudio,
      createPlayer: createAudioElementPlayer,
      onError: (e) => onSpeakError(e),
      onSpeakingChange: (on) => {
        setSpeaking(on);
        logVoice(on ? "読み上げ: 始まり（音声待ちを含む）" : "読み上げ: 終わり");
        recognizerRef.current?.setSpeaking(on);
      },
    });
    return () => {
      speakerRef.current?.cancel();
      onVoiceStopped();
    };
  }, [open, speakerOn]);

  // iPad などは、画面を触った操作の中で鳴らした音声要素でないと、あとから鳴らせない。
  // 読み上げがオンの間は、触るたびに音声要素を使えるようにしておく
  useEffect(() => {
    if (!open || !speakerOn) return;
    const events = ["pointerdown", "touchend", "click", "keydown"] as const;
    for (const e of events) document.addEventListener(e, unlockAudio, { passive: true });
    return () => {
      for (const e of events) document.removeEventListener(e, unlockAudio);
    };
  }, [open, speakerOn]);

  // マイクのオン・オフ。パネルを開いている間だけ動かす
  useEffect(() => {
    if (!open || !voiceOn || !voiceSupported) return;
    const handlers: RecognizerHandlers = {
      onInterim: (text) => onInterim(text),
      onFinal: (text) => onFinal(text),
      onVoice: (activity) => onVoice(activity),
      onListeningChange: setListening,
      onError: (message) => onRecognizerError(message),
    };
    // 調査用（Issue #149）: プレビュー版の iPad・iPhone では、言葉を聞き取らず、マイクを開いたままにできるかだけを確かめる
    const probing = isVoiceLogEnabled() && isAppleTouchDevice();
    const recognizer = probing ? createMicrophoneProbe(handlers) : createBrowserRecognizer(handlers);
    recognizerRef.current = recognizer;
    recognizer.setSpeaking(speakerRef.current?.isSpeaking() ?? false);
    recognizer.start();
    return () => {
      recognizer.stop();
      recognizerRef.current = null;
      window.clearTimeout(endTimerRef.current);
      utteranceRef.current = "";
      interimRef.current = "";
      setListening(false);
      setHeard("");
    };
  }, [open, voiceOn, voiceSupported]);

  // メニューの「新規の旅行」: AI パネルを開いて、最初の言葉を出す。決まった文なので、AI は呼ばない。
  // 読み上げは、パネルが開いてスピーカーの用意ができてから（上のスピーカーの用意のあとに動くよう、この順に置く）
  const seenNewTripRef = useRef(newTripCount);
  const greetingRef = useRef("");
  const onNewTrip = useEffectEvent(() => {
    greetingRef.current = newTripGreeting(selectedPlaces);
    addNote("greeting", greetingRef.current);
    setOpen(true);
  });
  const speakGreeting = useEffectEvent(() => {
    const text = greetingRef.current;
    if (!text) return;
    greetingRef.current = "";
    speak(text);
  });
  useEffect(() => {
    if (seenNewTripRef.current !== newTripCount) {
      seenNewTripRef.current = newTripCount;
      onNewTrip();
    }
    if (open) speakGreeting();
  }, [newTripCount, open]);

  // ---- 画面の操作 ----

  function toggleOpen() {
    if (open) {
      interrupt();
      setOpen(false);
    } else {
      setOpen(true);
    }
  }

  // 入力欄に書いた文字を送る
  function sendInput() {
    void send(input, "text");
  }

  // 会話欄のカードを押して選んだ内容を、自分の発言として送る
  function sendPick(text: string) {
    void send(text, "card");
  }

  function reset() {
    interrupt();
    carryRef.current = "";
    commit([]);
    memoryStartRef.current = 0;
    setNotes([]);
    setError(null);
    setInput("");
  }

  return {
    open,
    toggleOpen,
    messages,
    notes,
    turn,
    status,
    error,
    heard,
    input,
    setInput,
    sendInput,
    sendPick,
    interrupt,
    silence,
    reset,
    voiceSupported,
    voiceOn,
    toggleVoice: () => setVoiceOn((v) => !v),
    speakerOn,
    toggleSpeaker: () => setSpeakerOn((v) => !v),
    listening,
    speaking,
  };
}

function withWidgets(message: ChatMessage, widgets: ChatWidget[]): ChatMessage {
  return widgets.length > 0 ? { ...message, widgets } : message;
}

function withoutWidgets(message: ChatMessage): ChatMessage {
  if (!message.widgets) return message;
  const { widgets: _omit, ...rest } = message;
  void _omit;
  return rest;
}
