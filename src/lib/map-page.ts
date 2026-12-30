// 地図の 1 ピン = 1 つの場所（同じ地名で保存したページをまとめたもの）
export type MapPage = {
  id: string; // 地名をそのまま使う
  title: string;
  count: number;
  tags: string[];
  lat: number;
  lng: number;
};
