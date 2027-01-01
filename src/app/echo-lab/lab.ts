// 実験の決まりと集計（docs/plan-develop-echo-cancel.md の段階 1）。画面もマイクも知らない。

import { isLikelyEcho, shouldWaitForMore } from "@/lib/voice/echo";

export type Mode = "A" | "B" | "C";
export type Scene = 1 | 2 | 3 | 4;

export const MODES: Record<Mode, string> = {
  A: "引数なしの start()（今の方式）",
  B: "echoCancellation: true のトラックを渡す",
  C: 'echoCancellation: "all" のトラックを渡す',
};

export const SCENES: Record<Scene, { title: string; phrase: string | null; reading: boolean; counts: string }> = {
  1: { title: "黙って聞く", phrase: null, reading: true, counts: "誤検出" },
  2: { title: "長めに話しかける", phrase: "2日目をもう少しゆっくりにして", reading: true, counts: "認識" },
  3: { title: "短く話しかける", phrase: "止めて", reading: true, counts: "認識" },
  4: { title: "読み上げなし", phrase: "2日目をもう少しゆっくりにして", reading: false, counts: "認識" },
};

// 読み上げる文。人が言う言葉（2 日目・ゆっくり・止めて）は入れない。どちらの声が文字になったかを見分けるため
export const PASSAGE = [
  "金沢と白川郷を回る、二泊三日のプランを考えました。",
  "初日は、東京駅から北陸新幹線で金沢駅に向かい、お昼ごろに着きます。",
  "午後は兼六園と金沢城公園を歩いて、夕方にひがし茶屋街へ行きましょう。",
  "夜は、近江町市場のまわりで海の幸を楽しめます。",
  "次の日は、朝のうちにバスで白川郷へ移動します。",
  "合掌造りの集落を見学してから、高山まで足をのばすのもおすすめです。",
  "最後の日は、高山の古い町並みと朝市を見て、名古屋を経由して帰ります。",
  "移動時間の合計は、およそ九時間が目安です。",
];
const SPOKEN = PASSAGE.join("");

// 時刻は、読み上げ（場面 4 では聞き取り）を始めてからのミリ秒
export type Heard = { t: number; text: string; final: boolean };

export type Run = {
  id: string;
  mode: Mode;
  scene: Scene;
  cueAt: number | null; // 「話してください」の合図を出した時刻
  heard: Heard[];
  levels: { from: number; stepMs: number; db: number[] } | null; // マイクの音の大きさ（dBFS）。A では測らない
  notes: string[]; // 認識の再開やエラー
  override: boolean | null; // 人が直した判定
};

// 合図までの時間は、回ごとに 4〜7 秒でずらす（毎回同じ言葉に重ならないように）。方式が違っても、同じ回なら同じ
export function cueDelayMs(index: number) {
  return 4000 + (index % 4) * 1000;
}

function normalize(s: string) {
  return s.normalize("NFKC").replace(/[\s、。,.!?]/g, "").replace(/二日目/g, "2日目");
}

function matches(scene: Scene, text: string) {
  const s = normalize(text);
  if (scene === 1) return s !== "";
  if (scene === 3) return /止めて|とめて|停めて/.test(s);
  return s.includes("2日目") && s.includes("ゆっくり");
}

// 今のアプリ（echo.ts）なら捨てる・続きを待つ聞き取りか
export function appVerdict(scene: Scene, h: Heard): "drop" | "wait" | null {
  if (!SCENES[scene].reading) return null;
  if (isLikelyEcho(h.text, SPOKEN)) return "drop";
  if (!h.final && shouldWaitForMore(h.text, SPOKEN)) return "wait";
  return null;
}

// 言葉が確定した分と途中の分に分かれることがあるので、つなげた文でも確かめる
function firstMatch(run: Run, heard: Heard[]): Heard | null {
  let finals = "";
  for (const h of heard) {
    if (run.cueAt !== null && h.t < run.cueAt) continue;
    if (matches(run.scene, finals + h.text)) return h;
    if (h.final) finals += h.text;
  }
  return null;
}

// 場面 1 では「AI の声を文字にした」、ほかの場面では「話した言葉が文字になった」
export function autoHit(run: Run) {
  return firstMatch(run, run.heard) !== null;
}

export function isHit(run: Run) {
  return run.override ?? autoHit(run);
}

// 今のアプリの判定を通したあとに残る聞き取りだけで数える
export function appHit(run: Run) {
  return firstMatch(run, run.heard.filter((h) => appVerdict(run.scene, h) === null)) !== null;
}

// 合図から、言葉が文字になるまでの時間。人が反応する時間も含む
export function latencyMs(run: Run): number | null {
  const m = run.cueAt === null ? null : firstMatch(run, run.heard);
  return m && run.cueAt !== null ? m.t - run.cueAt : null;
}

export function heardBeforeCue(run: Run) {
  return run.cueAt !== null && run.heard.some((h) => h.t < run.cueAt! && h.text !== "");
}

export function percentile(values: number[], p: number): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))];
}

// 音の大きさを、始める前・読み上げ中（合図の前）・合図のあと 4 秒 に分ける
export function levelParts(run: Run) {
  const parts = { before: [] as number[], reading: [] as number[], afterCue: [] as number[] };
  if (!run.levels) return parts;
  const { from, stepMs, db } = run.levels;
  db.forEach((v, i) => {
    const t = from + i * stepMs;
    if (t < 0) parts.before.push(v);
    else if (run.cueAt === null || t < run.cueAt) parts.reading.push(v);
    else if (t < run.cueAt + 4000) parts.afterCue.push(v);
  });
  return parts;
}

export type Summary = { n: number; hits: number; appHits: number; beforeCue: number; latency: number | null };

export function summarize(runs: Run[], mode: Mode, scene: Scene): Summary {
  const own = runs.filter((r) => r.mode === mode && r.scene === scene);
  return {
    n: own.length,
    hits: own.filter(isHit).length,
    appHits: own.filter(appHit).length,
    beforeCue: own.filter(heardBeforeCue).length,
    latency: percentile(own.map(latencyMs).filter((v) => v !== null), 0.5),
  };
}

const sec = (ms: number) => `${(ms / 1000).toFixed(1)} 秒`;
const db = (values: number[]) => (values.length ? `${percentile(values, 0.5)} / ${percentile(values, 0.95)}` : "ー");

export const MODE_KEYS = Object.keys(MODES) as Mode[];
export const SCENE_KEYS = [1, 2, 3, 4] as Scene[];

// 文書に貼る結果（Markdown）
export function buildReport(runs: Run[], settings: Partial<Record<Mode, string>>, browser: string): string {
  const lines = [`ブラウザ: ${browser}`, ""];
  for (const m of MODE_KEYS) lines.push(`- ${m}: ${MODES[m]}${settings[m] ? `（${settings[m]}）` : ""}`);
  lines.push("", "| 場面 | 方式 | 回数 | 結果 | 今のアプリの判定を通すと | 合図の前の誤検出 | 文字になるまで（中央値） |", "|---|---|---|---|---|---|---|");
  for (const s of SCENE_KEYS) {
    for (const m of MODE_KEYS) {
      const x = summarize(runs, m, s);
      if (x.n === 0) continue;
      const { title, counts, reading, phrase } = SCENES[s];
      lines.push(
        `| ${s}. ${title} | ${m} | ${x.n} | ${counts} ${x.hits} 回 | ${reading ? `${counts} ${x.appHits} 回` : "ー"} | ${reading && phrase ? `${x.beforeCue} 回` : "ー"} | ${x.latency === null ? "ー" : sec(x.latency)} |`,
      );
    }
  }
  lines.push("", "マイクの音の大きさ（dBFS。中央値 / 95% 点）", "", "| 場面 | 方式 | 始める前 | 読み上げ中（合図の前） | 合図のあと 4 秒 |", "|---|---|---|---|---|");
  for (const s of SCENE_KEYS) {
    for (const m of MODE_KEYS) {
      const parts = runs.filter((r) => r.mode === m && r.scene === s && r.levels).map(levelParts);
      if (parts.length === 0) continue;
      lines.push(`| ${s} | ${m} | ${db(parts.flatMap((p) => p.before))} | ${SCENES[s].reading ? db(parts.flatMap((p) => p.reading)) : "ー"} | ${db(parts.flatMap((p) => p.afterCue))} |`);
    }
  }
  lines.push("", "聞き取った文字（確定した分。なければ最後の途中の分）", "");
  for (const s of SCENE_KEYS) {
    for (const m of MODE_KEYS) {
      runs
        .filter((r) => r.mode === m && r.scene === s)
        .forEach((r, i) => {
          const mark = `${isHit(r) ? "○" : "×"}${r.override === null ? "" : "（手で直した）"}`;
          const notes = r.notes.length ? `［${r.notes.join("、")}］` : "";
          lines.push(`- ${m}-${s} ${i + 1} 回目 ${mark}: ${finalText(r) || "（なし）"}${notes}`);
        });
    }
  }
  return lines.join("\n");
}

export function finalText(run: Run) {
  const finals = run.heard.filter((h) => h.final).map((h) => h.text);
  return finals.length ? finals.join(" / ") : (run.heard.at(-1)?.text ?? "");
}
