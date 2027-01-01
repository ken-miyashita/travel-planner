"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { appVerdict, buildReport, finalText, isHit, latencyMs, MODE_KEYS, MODES, SCENE_KEYS, SCENES, summarize, type Heard, type Mode, type Scene } from "./lab";
import { openMic, runTrial, type Mic } from "./runner";
import { getSaved, getServerSaved, subscribe, update } from "./store";

type Phase = "idle" | "prepare" | "listen" | "cue" | "rest";

const REST_MS = 2000; // 続けて行うときの、回と回の間

export function EchoLab() {
  const saved = useSyncExternalStore(subscribe, getSaved, getServerSaved);
  const [mode, setMode] = useState<Mode>("A");
  const [scene, setScene] = useState<Scene>(1);
  const [times, setTimes] = useState(3);
  const [phase, setPhase] = useState<Phase>("idle");
  const [progress, setProgress] = useState("");
  const [heard, setHeard] = useState<Heard[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [micLabel, setMicLabel] = useState("");
  const micRef = useRef<{ mode: Mode; mic: Mic } | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  function closeMic() {
    micRef.current?.mic.close();
    micRef.current = null;
  }

  useEffect(
    () => () => {
      abortRef.current?.abort();
      micRef.current?.mic.close();
      micRef.current = null;
    },
    [],
  );

  // アプリに組み込むときと同じく、B・C ではマイクを開いたまま、同じトラックを使い続ける
  async function prepareMic(m: Mode, signal: AbortSignal): Promise<Mic | null> {
    const open = micRef.current;
    if (open && open.mode === m && open.mic.track.readyState === "live") return open.mic;
    closeMic();
    setMicLabel("");
    if (m === "A") return null;
    const mic = await openMic(m, signal);
    micRef.current = { mode: m, mic };
    setMicLabel(mic.label);
    update((s) => ({ ...s, settings: { ...s.settings, [m]: mic.settings } }));
    return mic;
  }

  async function start() {
    const controller = new AbortController();
    abortRef.current = controller;
    setError(null);
    setMessage("");
    setPhase("prepare");
    try {
      for (let i = 0; i < times; i++) {
        const mic = await prepareMic(mode, controller.signal);
        if (controller.signal.aborted) break;
        setProgress(`${i + 1} / ${times} 回目`);
        setHeard([]);
        const index = getSaved().runs.filter((r) => r.mode === mode && r.scene === scene).length;
        const run = await runTrial(mode, scene, index, mic, controller.signal, { onPhase: setPhase, onHeard: setHeard });
        update((s) => ({ ...s, runs: [...s.runs, run] }));
        if (i < times - 1) {
          setPhase("rest");
          await new Promise((resolve) => setTimeout(resolve, REST_MS));
        }
      }
    } catch (e) {
      if (!controller.signal.aborted) setError(e instanceof Error ? e.message : String(e));
    } finally {
      if (controller.signal.aborted) closeMic();
      abortRef.current = null;
      setPhase("idle");
      setProgress("");
    }
  }

  function setOverride(id: string, hit: boolean) {
    update((s) => ({ ...s, runs: s.runs.map((r) => (r.id === id ? { ...r, override: hit } : r)) }));
  }

  function remove(id: string) {
    update((s) => ({ ...s, runs: s.runs.filter((r) => r.id !== id) }));
  }

  function clearAll() {
    if (window.confirm("この実験の結果を、すべて消しますか？")) update(() => ({ runs: [], settings: {} }));
  }

  async function copyReport() {
    const chrome = navigator.userAgent.match(/Chrome\/(\d+)/)?.[1];
    try {
      await navigator.clipboard.writeText(buildReport(saved.runs, saved.settings, chrome ? `Chrome ${chrome}` : "Chrome 以外"));
      setMessage("結果をコピーしました");
    } catch {
      setMessage("コピーできませんでした");
    }
  }

  function downloadJson() {
    const url = URL.createObjectURL(new Blob([JSON.stringify(saved)], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "echo-lab.json";
    a.click();
    URL.revokeObjectURL(url);
  }

  const running = phase !== "idle";
  const { phrase } = SCENES[scene];
  const shown = saved.runs.filter((r) => r.mode === mode && r.scene === scene);
  const choice = (on: boolean) => `rounded-lg border px-3 py-2 text-left text-sm disabled:opacity-50 ${on ? "border-red-600 bg-red-50 dark:bg-red-950" : "border-zinc-300 dark:border-zinc-700"}`;
  const small = "rounded border border-zinc-300 px-2 py-0.5 text-xs dark:border-zinc-700";

  return (
    <main className="mx-auto flex w-full max-w-4xl flex-col gap-6 px-6 py-8">
      <h1 className="text-2xl font-semibold">エコーキャンセルの実験</h1>
      <p className="text-sm text-zinc-500">
        スピーカーの音量とマイクとの距離は、最後まで変えないでください。イヤホンは外します。ほかのタブの AI パネルは閉じてください（マイクが二重に動くため）。
      </p>

      <section className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-2">
          <h2 className="font-semibold">マイクの方式</h2>
          {MODE_KEYS.map((m) => (
            <button key={m} type="button" disabled={running} aria-pressed={mode === m} onClick={() => setMode(m)} className={choice(mode === m)}>
              <b>{m}</b> {MODES[m]}
            </button>
          ))}
        </div>
        <div className="flex flex-col gap-2">
          <h2 className="font-semibold">場面</h2>
          {SCENE_KEYS.map((s) => (
            <button key={s} type="button" disabled={running} aria-pressed={scene === s} onClick={() => setScene(s)} className={choice(scene === s)}>
              <b>{s}</b> {SCENES[s].title}
              {SCENES[s].phrase && `（「${SCENES[s].phrase}」）`}
            </button>
          ))}
        </div>
      </section>

      {mode === "C" && (
        <p className="text-sm text-amber-700 dark:text-amber-400">
          C は、A と B が全部終わってから試してください。Mac が「システム音声の録音」の許可を求めることがあり、許可を待つ間、Mac 全体の音が止まるおそれがあります。
        </p>
      )}

      <section className="flex flex-wrap items-center gap-3">
        <label className="text-sm">
          続けて行う回数{" "}
          <select value={times} disabled={running} onChange={(e) => setTimes(Number(e.target.value))} className="rounded border border-zinc-300 bg-transparent px-2 py-1 dark:border-zinc-700">
            {[1, 3, 5, 10].map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
        {running ? (
          <button type="button" onClick={() => abortRef.current?.abort()} className="rounded-full border border-zinc-300 px-5 py-2 text-sm font-medium">
            やめる（この回は数えない）
          </button>
        ) : (
          <button type="button" onClick={() => void start()} className="rounded-full bg-foreground px-5 py-2 text-sm font-medium text-background">
            {mode}-{scene} を始める
          </button>
        )}
        <span className="text-sm text-zinc-500">{progress}</span>
      </section>

      <div
        role="status"
        className={`flex min-h-32 flex-col items-center justify-center rounded-xl p-6 text-center text-2xl font-bold ${phase === "cue" ? "bg-red-600 text-white" : "bg-zinc-100 dark:bg-zinc-900"}`}
      >
        {phase === "idle" && <span className="text-base font-normal">{phrase ? `始めたら、赤くなるまで待って「${phrase}」と言う` : "始めたら、終わるまで黙っている"}</span>}
        {phase === "prepare" && "準備しています…（許可の画面が出ていたら、許可する）"}
        {phase === "listen" && (phrase ? "まだ話さない" : "黙って聞く")}
        {phase === "cue" && `今、言う: 「${phrase}」`}
        {phase === "rest" && "次の回を待っています…"}
      </div>
      {error && <p className="text-sm text-red-700 dark:text-red-400">{error}</p>}

      <section className="flex flex-col gap-2">
        <h2 className="font-semibold">聞き取った文字（この回）</h2>
        <p className="text-xs text-zinc-500">
          {saved.settings[mode] ?? (mode === "A" ? "Chrome がマイクを開くので、設定と音の大きさは分からない" : "設定は、始めると出る")}
          {micLabel && mode !== "A" && ` ・ ${micLabel}`}
        </p>
        <ol className="max-h-60 overflow-y-auto text-sm">
          {heard.map((h, i) => {
            const verdict = appVerdict(scene, h);
            return (
              <li key={i} className={h.final ? "font-semibold" : "text-zinc-500"}>
                {(h.t / 1000).toFixed(1)} 秒 {h.final ? "確定" : "途中"}: {h.text}
                {verdict && <span className="ml-2 text-xs text-amber-700">{verdict === "drop" ? "今のアプリなら捨てる" : "今のアプリなら続きを待つ"}</span>}
              </li>
            );
          })}
        </ol>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="font-semibold">集計</h2>
        <table className="text-sm">
          <thead>
            <tr className="text-left">
              <th>場面</th>
              {MODE_KEYS.map((m) => (
                <th key={m}>{m}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {SCENE_KEYS.map((s) => (
              <tr key={s} className="border-t border-zinc-200 dark:border-zinc-800">
                <td className="py-1">
                  {s}. {SCENES[s].title}（{SCENES[s].counts}）{s === 1 && " 基準: 10 回中 1 回以下"}
                  {s === 2 && " 基準: 10 回中 8 回以上"}
                </td>
                {MODE_KEYS.map((m) => {
                  const x = summarize(saved.runs, m, s);
                  return <td key={m}>{x.n === 0 ? "ー" : `${x.hits} / ${x.n}`}</td>;
                })}
              </tr>
            ))}
          </tbody>
        </table>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={small} onClick={() => void copyReport()} disabled={saved.runs.length === 0}>
            結果をコピー
          </button>
          <button type="button" className={small} onClick={downloadJson} disabled={saved.runs.length === 0}>
            詳しい記録を保存（JSON。音は入らない）
          </button>
          <button type="button" className={small} onClick={clearAll} disabled={running || saved.runs.length === 0}>
            すべて消す
          </button>
          <span className="text-xs text-zinc-500">{message}</span>
        </div>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="font-semibold">
          {mode}-{scene} の各回
        </h2>
        <p className="text-xs text-zinc-500">
          {scene === 1 ? "○ は、AI の声を文字にした（誤検出）。" : "○ は、話した言葉が意味の通る文字になった。"}自動の判定が違うときは、○ か × を押して直す。言い間違えた回は消す。
        </p>
        <ol className="flex flex-col gap-1 text-sm">
          {shown.map((r, i) => {
            const latency = latencyMs(r);
            return (
              <li key={r.id} className="flex items-start gap-2">
                <span className="w-8 flex-none">{i + 1}.</span>
                <button type="button" aria-pressed={isHit(r)} onClick={() => setOverride(r.id, true)} className={`${small} ${isHit(r) ? "bg-foreground text-background" : ""}`}>
                  ○
                </button>
                <button type="button" aria-pressed={!isHit(r)} onClick={() => setOverride(r.id, false)} className={`${small} ${isHit(r) ? "" : "bg-foreground text-background"}`}>
                  ×
                </button>
                <span className="flex-1">
                  {finalText(r) || "（文字なし）"}
                  {latency !== null && <span className="ml-2 text-xs text-zinc-500">合図から {(latency / 1000).toFixed(1)} 秒</span>}
                  {r.notes.length > 0 && <span className="ml-2 text-xs text-zinc-500">{r.notes.join("、")}</span>}
                </span>
                <button type="button" className={small} onClick={() => remove(r.id)}>
                  消す
                </button>
              </li>
            );
          })}
        </ol>
      </section>
    </main>
  );
}
