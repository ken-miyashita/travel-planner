"use client";

import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from "react";

// 地図で選んでいる場所（地名の一覧）。地図と AI パネルの両方から使うので、共通の親に置く
// （docs/plan-develop-voice.md の段階 4）。地図のピンの id は地名そのもの。
//
// あわせて、AI が読み上げている地名のピンを目立たせるための値も、ここで分け合う。
// - 地図は、ピンの地名の一覧を registerPlaceNames で知らせる
// - パネルは、getPlaceNames で地名を読み、読み上げに合わせて setHighlightedIds で目立たせるピンを決める

type SelectedPlaces = {
  selectedIds: string[];
  toggle: (id: string) => void;
  addSelected: (ids: string[]) => void; // まだ選んでいないものを選んだ状態にする（選んでいるものは外さない）
  highlightedIds: string[];
  setHighlightedIds: (ids: string[]) => void;
  registerPlaceNames: (names: string[]) => void;
  getPlaceNames: () => string[];
};

const SelectedPlacesContext = createContext<SelectedPlaces | null>(null);

export function SelectedPlacesProvider({ children }: { children: ReactNode }) {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const toggle = useCallback((id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }, []);
  const addSelected = useCallback((ids: string[]) => {
    setSelectedIds((prev) => [...prev, ...ids.filter((id, i) => !prev.includes(id) && ids.indexOf(id) === i)]);
  }, []);
  const [highlightedIds, setHighlightedIds] = useState<string[]>([]);
  // 地名の一覧は画面に出さないので、描画し直さずに済むよう ref に持つ
  const placeNamesRef = useRef<string[]>([]);
  const registerPlaceNames = useCallback((names: string[]) => {
    placeNamesRef.current = names;
  }, []);
  const getPlaceNames = useCallback(() => placeNamesRef.current, []);
  const value = useMemo(
    () => ({ selectedIds, toggle, addSelected, highlightedIds, setHighlightedIds, registerPlaceNames, getPlaceNames }),
    [selectedIds, toggle, addSelected, highlightedIds, registerPlaceNames, getPlaceNames],
  );
  return <SelectedPlacesContext.Provider value={value}>{children}</SelectedPlacesContext.Provider>;
}

export function useSelectedPlaces(): SelectedPlaces {
  const value = useContext(SelectedPlacesContext);
  if (!value) throw new Error("SelectedPlacesProvider の中で使ってください");
  return value;
}
