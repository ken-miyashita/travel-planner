// 実験の結果をブラウザ（localStorage）に残す。再読み込みしても消えない。音は残さない。

import type { Mode, Run } from "./lab";

export type Saved = { runs: Run[]; settings: Partial<Record<Mode, string>> };

const KEY = "echo-lab";
const EMPTY: Saved = { runs: [], settings: {} };
let saved: Saved | null = null;
const listeners = new Set<() => void>();

export function getSaved(): Saved {
  if (!saved) {
    try {
      saved = JSON.parse(localStorage.getItem(KEY) ?? "null") ?? EMPTY;
    } catch {
      saved = EMPTY;
    }
  }
  return saved!;
}

export const getServerSaved = () => EMPTY;

export function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}

export function update(change: (prev: Saved) => Saved) {
  saved = change(getSaved());
  localStorage.setItem(KEY, JSON.stringify(saved));
  listeners.forEach((fn) => fn());
}
