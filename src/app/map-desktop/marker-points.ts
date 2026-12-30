"use client";

import { useMap } from "@vis.gl/react-google-maps";
import { useCallback, useEffect, useRef, useState } from "react";

// ピンの先端から、吹き出し線を結ぶピンの頭までの高さ
export const PIN_HEAD_OFFSET = 28;

type Point = { x: number; y: number };

// 地図の上の位置（画面の左上からの px）を、地図の動きに合わせてリアルタイムに求める。
// 地図をパン・ズームしたり、ウインドウの大きさを変えたりするたびに計算し直す。
export function useMarkerPoints(pages: { id: string; lat: number; lng: number }[]): Record<string, Point> {
  const map = useMap();
  const [points, setPoints] = useState<Record<string, Point>>({});
  const overlayRef = useRef<google.maps.OverlayView | null>(null);
  const pagesRef = useRef(pages);

  const update = useCallback(() => {
    const projection = overlayRef.current?.getProjection();
    if (!projection) return;
    const next: Record<string, Point> = {};
    for (const p of pagesRef.current) {
      const px = projection.fromLatLngToContainerPixel(new google.maps.LatLng(p.lat, p.lng));
      if (px) next[p.id] = { x: px.x, y: px.y };
    }
    setPoints(next);
  }, []);

  useEffect(() => {
    if (!map) return;
    const overlay = new google.maps.OverlayView();
    overlay.onAdd = () => {};
    overlay.onRemove = () => {};
    overlay.draw = update;
    overlay.setMap(map);
    overlayRef.current = overlay;

    const listeners = ["bounds_changed", "center_changed", "zoom_changed", "idle", "projection_changed"].map((event) =>
      map.addListener(event, update),
    );
    window.addEventListener("resize", update);
    return () => {
      listeners.forEach((l) => l.remove());
      window.removeEventListener("resize", update);
      overlay.setMap(null);
      overlayRef.current = null;
    };
  }, [map, update]);

  // 選んだ場所が変わったら、すぐ計算し直す
  useEffect(() => {
    pagesRef.current = pages;
    update();
  }, [pages, update]);

  return points;
}
