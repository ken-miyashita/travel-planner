"use client";

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";

// 地図で選んでいる場所（地名の一覧）。地図とチャットパネルの両方から使うので、共通の親に置く
// （docs/plan-develop-voice.md の段階 4）。地図のピンの id は地名そのもの。

type SelectedPlaces = {
  selectedIds: string[];
  toggle: (id: string) => void;
};

const SelectedPlacesContext = createContext<SelectedPlaces | null>(null);

export function SelectedPlacesProvider({ children }: { children: ReactNode }) {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const toggle = useCallback((id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }, []);
  const value = useMemo(() => ({ selectedIds, toggle }), [selectedIds, toggle]);
  return <SelectedPlacesContext.Provider value={value}>{children}</SelectedPlacesContext.Provider>;
}

export function useSelectedPlaces(): SelectedPlaces {
  const value = useContext(SelectedPlacesContext);
  if (!value) throw new Error("SelectedPlacesProvider の中で使ってください");
  return value;
}
