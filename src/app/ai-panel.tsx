"use client";

import { Fragment, useEffect, useEffectEvent, useRef, useState, useSyncExternalStore, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import { CLOSED_TEXT, addChatNote, newTripGreeting, type ChatNote } from "@/lib/chat-notes";
import { MAX_MESSAGE_LENGTH, readChatEvents, trimToolRecords, type ChatMessage, type OpenTripRequest, type ToolCallRecord } from "@/lib/chat-protocol";
import { PLANNING_TOOL_NAMES, isPlanEvent, type ChatWidget } from "@/lib/plan-events";
import { createBrowserRecognizer, isBrowserVoiceSupported } from "@/lib/voice/browser";
import { isLikelyEcho, shouldWaitForMore } from "@/lib/voice/echo";
import { createAudioElementPlayer, createGoogleSpeaker, fetchTtsAudio, unlockAudio } from "@/lib/voice/google";
import { DEFAULT_CHARS_PER_SEC, findPlaceMentions, highlightWindows, updateCharsPerSec } from "@/lib/voice/mentions";
import { takeSentences } from "@/lib/voice/sentences";
import type { Recognizer, Speaker } from "@/lib/voice/types";
import { MessageBubble } from "./message-bubble";
import { ChatWidgetView, SampleConversation } from "./plan-chat-widgets";
import { usePlans } from "./plans";
import { useSelectedPlaces } from "./selected-places";

// 右上の「AI チャット」ボタンと、右側に開く AI パネル（docs/plan-develop-voice.md の段階 1・2）。
// 部品の呼び名は docs/ui-components.md の「AI パネル」に合わせる。上から、パネルの見出し・話題欄・
// 会話欄・入力欄が並ぶ。プランカードは AI パネルではなく、地図画面の左の列に出す。
// 地図の画面とは切り離した 1 つの部品にして、会話の状態もこの中に持つ。
// ほかの画面にも出すときは、layout.tsx に移す。
//
// 声のやり取り（段階 2）: パネルを開くとマイクがつく。話した途中の文字を会話欄に出し、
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

type Status = "idle" | "waiting" | "tool" | "planning_tool";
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
// 読み終えてからこの間に届いた文字起こしも、読み上げ声かどうかを確かめる
const ECHO_GRACE_MS = 1500;

const noopSubscribe = () => () => {};

export function AiPanel() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [turn, setTurn] = useState<{ user: string; reply: string; widgets: ChatWidget[] } | null>(null);
  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState<string | null>(null);
  const [input, setInput] = useState("");
  const [voiceOn, setVoiceOn] = useState(true); // マイク（デフォルトはオン。パネルを閉じても覚えておく）
  const [speakerOn, setSpeakerOn] = useState(true); // 読み上げ（デフォルトはオン）
  const [listening, setListening] = useState(false);
  const [heard, setHeard] = useState(""); // 話している途中の文字起こし（確定した分＋途中）

  // 音声の対応は、ブラウザの中でしか分からない（サーバーでの描画では false）
  const voiceSupported = useSyncExternalStore(noopSubscribe, isBrowserVoiceSupported, () => false);
  const { sample, applyEvent, openTrip, shownTrip, shownPlan, closedCount, newTripCount, uiChanges, getUiChanges } = usePlans();
  const {
    selectedIds: selectedPlaces,
    toggle: toggleSelected,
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
  const lastSpokenRef = useRef(""); // 直近の返答で読み上げた文（読み上げ声を見分けるため）
  const recognizerRef = useRef<Recognizer | null>(null);
  const speakerRef = useRef<Speaker | null>(null);
  const speakerEnabledRef = useRef(false); // パネルが開いていて、スピーカーがオン
  const charsPerSecRef = useRef(DEFAULT_CHARS_PER_SEC); // 読み上げの速さの見積もり
  const highlightTimersRef = useRef<number[]>([]);
  const highlightCountsRef = useRef(new Map<string, number>()); // 同じ地名の期間が重なっても数えて外す
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: "end" });
  }, [messages, turn, status, error, heard]);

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
    lastSpokenRef.current += text;
  }

  // 読み上げた文の記録を、新しい返答のために始め直す。読み上げを止めた直後にも、マイクが拾った読み上げ声の
  // 文字起こしが届くので、いままで読んでいた文は残しておく（人の声と間違えて、次の返答を止めないように）
  function startSpokenRecord() {
    if (!speakerRef.current?.isSpeaking(ECHO_GRACE_MS)) lastSpokenRef.current = "";
  }

  // 会話欄のボタンを押したら、読み上げをその場で止める。返答の途中なら、文字は続けて出し、残りは読み上げない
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
    startSpokenRecord();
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

  // 読み上げ中（直後も含む）に聞こえた言葉が読み上げ声なら、無視する
  function isEcho(text: string) {
    return speakerRef.current?.isSpeaking(ECHO_GRACE_MS) === true && isLikelyEcho(text, lastSpokenRef.current);
  }

  // 人が話し始めたら、読み上げと進行中の返答を止める
  function bargeIn() {
    if (speakerRef.current?.isSpeaking() || turnRef.current) interrupt();
  }

  const onInterim = useEffectEvent((text: string) => {
    const trimmed = text.trim();
    if (trimmed && isEcho(trimmed)) return;
    if (trimmed) {
      // 読み上げ中の短い聞き取りは、AI の声の聞き違いかもしれないので、続きが届くまで止めない
      const speaking = speakerRef.current?.isSpeaking(ECHO_GRACE_MS) === true;
      if (!(speaking && shouldWaitForMore(trimmed, lastSpokenRef.current))) bargeIn();
      window.clearTimeout(endTimerRef.current); // まだ話している
    }
    interimRef.current = trimmed;
    showHeard();
  });

  const onFinal = useEffectEvent((text: string) => {
    const trimmed = text.trim();
    if (!trimmed || isEcho(trimmed)) return;
    bargeIn();
    utteranceRef.current = [utteranceRef.current, trimmed].filter(Boolean).join(" ");
    interimRef.current = "";
    showHeard();
    window.clearTimeout(endTimerRef.current);
    endTimerRef.current = window.setTimeout(() => {
      const said = utteranceRef.current;
      utteranceRef.current = "";
      interimRef.current = "";
      setHeard("");
      if (said) void send(said, "voice");
    }, END_OF_SPEECH_MS);
  });

  const onRecognizerError = useEffectEvent((message: string) => setError(message));
  const onVoiceStopped = useEffectEvent(() => clearHighlights());
  const onSpeakError = useEffectEvent(() => setError("読み上げの音声を受け取れなかった文がありました（文字は上に出ています）"));

  // スピーカーのオン・オフ。パネルを開いている間だけ読み上げる
  useEffect(() => {
    speakerEnabledRef.current = open && speakerOn;
    if (!open || !speakerOn) return;
    speakerRef.current ??= createGoogleSpeaker({
      fetchAudio: fetchTtsAudio,
      createPlayer: createAudioElementPlayer,
      onError: () => onSpeakError(),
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
    const recognizer = createBrowserRecognizer({
      onInterim: (text) => onInterim(text),
      onFinal: (text) => onFinal(text),
      onListeningChange: setListening,
      onError: (message) => onRecognizerError(message),
    });
    recognizerRef.current = recognizer;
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
    startSpokenRecord();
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

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    void send(input, "text");
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    // Enter で送る。Shift+Enter は改行。日本語の変換中の Enter では送らない
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void send(input, "text");
    }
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

  const busy = turn !== null;
  // カードを選べるのは、一番新しい返答のものだけ。返答の途中や、そのあとで旅行を閉じた・変えたときは選べない
  const pickableIndex = busy || notes.some((n) => n.at === messages.length) ? -1 : messages.length - 1;

  return (
    <>
      <button
        type="button"
        onClick={toggleOpen}
        aria-expanded={open}
        className="fixed top-4 right-4 z-40 rounded-full bg-foreground px-5 py-3 text-sm font-medium text-background shadow-lg"
      >
        AI チャット
      </button>

      {/* 閉じている間も置いておき、フェードイン・フェードアウトで出入りさせる。下端は Google マップの操作ボタンに重ならない位置 */}
      {(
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
                  <button
                    type="button"
                    onClick={() => setVoiceOn((v) => !v)}
                    aria-pressed={voiceOn}
                    aria-label={voiceOn ? "マイク オン" : "マイク オフ"}
                    title={voiceOn ? "マイク オン" : "マイク オフ"}
                    className={`relative flex h-7 w-7 items-center justify-center rounded-full ${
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
                  <button
                    type="button"
                    onClick={() => setSpeakerOn((v) => !v)}
                    aria-pressed={speakerOn}
                    aria-label={speakerOn ? "スピーカー オン" : "スピーカー オフ"}
                    title={speakerOn ? "スピーカー オン" : "スピーカー オフ"}
                    className={`flex h-7 w-7 items-center justify-center rounded-full ${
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
                </>
              )}

              <button
                type="button"
                onClick={reset}
                aria-label="最初から"
                title="最初から"
                className="flex h-7 w-7 items-center justify-center rounded-full text-zinc-500 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M3 12a9 9 0 1 0 3-6.7" />
                  <path d="M3 4v5h5" />
                </svg>
              </button>
            </div>
          </header>

          <TopicBar places={selectedPlaces} onRemove={toggleSelected} />

          <ChatLog onPressButton={silence}>
            <SampleConversation />
            {messages.length === 0 && notes.length === 0 && !turn && !heard && !sample && (
              <p className="text-zinc-500">
                {selectedPlaces.length > 0
                  ? `${(voiceOn && voiceSupported) ? "話しかけて" : "聞いて"}みてください。例: 「この${selectedPlaces.length === 1 ? "場所" : ` ${selectedPlaces.length} か所`}の見どころは？」「どう回るといい？」`
                  : `保存した場所について${(voiceOn && voiceSupported) ? "話しかけて" : "聞いて"}みてください。例: 「京都で保存した場所はどこ？」「前に作った旅行を見せて」`}
              </p>
            )}
            {!voiceSupported && (
              <p className="text-xs text-zinc-500">このブラウザでは声のやり取りを使えません。パソコンの Chrome で開いてください。</p>
            )}
            {messages.map((m, i) => (
              <Fragment key={i}>
                <ChatNotes notes={notes} at={i} />
                <MessageBubble role={m.role} text={m.content} />
                {m.widgets?.map((w, j) => (
                  <ChatWidgetView key={j} widget={w} onPick={i === pickableIndex ? (text) => void send(text, "card") : undefined} />
                ))}
              </Fragment>
            ))}
            <ChatNotes notes={notes} at={messages.length} />
            {turn && <MessageBubble role="user" text={turn.user} />}
            {turn?.reply && <MessageBubble role="assistant" text={turn.reply} />}
            {turn?.widgets.map((w, j) => <ChatWidgetView key={j} widget={w} />)}
            {status !== "idle" && <p className="text-xs text-zinc-500">{STATUS_TEXT[status]}</p>}
            {heard && <MessageBubble role="user" text={heard} draft />}
            {error && <p className="text-xs text-red-600 dark:text-red-400">{error}</p>}
            <div ref={bottomRef} />
          </ChatLog>

          <ChatInput
            value={input}
            onChange={setInput}
            onSubmit={onSubmit}
            onKeyDown={onKeyDown}
            placeholder={(voiceOn && voiceSupported) ? "話しかけるか、ここに書く（Enter で送信）" : "話しかける（Enter で送信）"}
            busy={busy}
            onStop={interrupt}
          />
        </aside>
      )}
    </>
  );
}

const STATUS_TEXT: Record<Exclude<Status, "idle">, string> = {
  waiting: "考えています…",
  tool: "保存したデータを調べています…",
  planning_tool: "プランを作っています…",
};

function withWidgets(message: ChatMessage, widgets: ChatWidget[]): ChatMessage {
  return widgets.length > 0 ? { ...message, widgets } : message;
}

function withoutWidgets(message: ChatMessage): ChatMessage {
  if (!message.widgets) return message;
  const { widgets: _omit, ...rest } = message;
  void _omit;
  return rest;
}

// 話題欄: 地図で選んだ場所を並べる。押すと話題から外す
function TopicBar({ places, onRemove }: { places: string[]; onRemove: (place: string) => void }) {
  return (
    <div className="border-b border-zinc-200 px-4 py-2 text-xs dark:border-zinc-800">
      {places.length === 0 ? (
        <p className="text-zinc-500">地図のピンを押して選ぶと、その場所を話題にできます</p>
      ) : (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-zinc-500">話題:</span>
          {places.map((place) => (
            <button
              key={place}
              type="button"
              onClick={() => onRemove(place)}
              title="話題から外す"
              className="rounded-full bg-red-50 px-2 py-0.5 text-red-700 hover:bg-red-100 dark:bg-red-950 dark:text-red-300"
            >
              {place} ×
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// 旅行を開いた・閉じたの区切りと、「新規の旅行」の最初の言葉（決まりは lib/chat-notes.ts）
function ChatNotes({ notes, at }: { notes: ChatNote[]; at: number }) {
  return notes
    .filter((n) => n.at === at)
    .map((n) => (n.kind === "greeting" ? <MessageBubble key={n.kind} role="assistant" text={n.text} /> : <ChatDivider key={n.kind} text={n.text} />));
}

function ChatDivider({ text }: { text: string }) {
  return <p className="border-t border-zinc-200 pt-2 text-center text-xs text-zinc-500 dark:border-zinc-800">{text}</p>;
}

// 会話欄: AI との会話が流れる欄
function ChatLog({ children, onPressButton }: { children: ReactNode; onPressButton: () => void }) {
  return (
    <div
      // カード・比較表・旅行一覧の、どのボタンでも同じように知らせる
      onClickCapture={(e) => {
        if (e.target instanceof Element && e.target.closest("button")) onPressButton();
      }}
      className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-4 text-sm leading-relaxed"
    >
      {children}
    </div>
  );
}

// 入力欄: 文字を打って送る。AI が答えている間は「止める」
function ChatInput({
  value,
  onChange,
  onSubmit,
  onKeyDown,
  placeholder,
  busy,
  onStop,
}: {
  value: string;
  onChange: (value: string) => void;
  onSubmit: (e: FormEvent) => void;
  onKeyDown: (e: KeyboardEvent<HTMLTextAreaElement>) => void;
  placeholder: string;
  busy: boolean;
  onStop: () => void;
}) {
  return (
    <form onSubmit={onSubmit} className="flex gap-2 border-t border-zinc-200 p-3 dark:border-zinc-800">
      <textarea
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={onKeyDown}
        rows={2}
        placeholder={placeholder}
        className="flex-1 resize-none rounded-lg border border-zinc-300 bg-transparent px-3 py-2 text-sm dark:border-zinc-700"
      />
      {busy ? (
        <button
          type="button"
          onClick={onStop}
          className="self-end rounded-full border border-zinc-300 px-4 py-2 text-sm font-medium dark:border-zinc-700"
        >
          止める
        </button>
      ) : (
        <button
          type="submit"
          disabled={!value.trim()}
          className="self-end rounded-full bg-foreground px-4 py-2 text-sm font-medium text-background disabled:opacity-40"
        >
          送信
        </button>
      )}
    </form>
  );
}
