// 段階 1 の見本のプラン（docs/plan-develop-interactive-planning.md）。
// AI とデータベースにつなぐまで、画面の見た目を確かめるためだけに使う。手元（npm run dev）で
// 地図画面を ?plan-sample 付きで開くと出る。場所・時間・金額は見た目のための例で、正しい値ではない。

import type { LatLng, Plan, Spot, TransportOption, Trip } from "./plan";

const p = (lat: number, lng: number): LatLng => ({ lat, lng });
const spot = (name: string, lat: number, lng: number): Spot => ({ name, lat, lng });

const HOME = spot("自宅（横浜）", 35.4658, 139.6223);
const KANAZAWA = spot("金沢", 36.5781, 136.6478);
const KENROKUEN = spot("兼六園", 36.5621, 136.6627);
const SHIRAKAWAGO = spot("白川郷", 36.2577, 136.9063);
const TAKAYAMA = spot("高山", 36.1408, 137.2522);

// 北陸新幹線のあたり（東京・大宮・長野・富山）
const TRAIN_HOME_TO_KANAZAWA = [p(35.4658, 139.6223), p(35.6812, 139.7671), p(35.9064, 139.6237), p(36.643, 138.1887), p(36.7016, 137.2133), p(36.5781, 136.6478)];
// 金沢から白川郷を通って高山へ（東海北陸道のあたり）
const CAR_KANAZAWA_TO_SHIRAKAWAGO = [p(36.5781, 136.6478), p(36.5621, 136.6627), p(36.45, 136.78), p(36.35, 136.85), p(36.2577, 136.9063)];
const CAR_SHIRAKAWAGO_TO_TAKAYAMA = [p(36.2577, 136.9063), p(36.2, 137.05), p(36.1408, 137.2522)];
// 高山から名古屋を通って横浜へ（高山本線・東海道新幹線のあたり）
const TRAIN_TAKAYAMA_TO_HOME = [p(36.1408, 137.2522), p(35.8063, 137.244), p(35.4093, 136.7565), p(35.1709, 136.8815), p(34.7038, 137.735), p(34.9719, 138.389), p(35.5076, 139.6175), p(35.4658, 139.6223)];
// 車で横浜から金沢へ（関越道・上信越道・北陸道のあたり）
const CAR_HOME_TO_KANAZAWA = [p(35.4658, 139.6223), p(35.75, 139.45), p(36.39, 139.06), p(36.65, 138.19), p(36.7016, 137.2133), p(36.5781, 136.6478)];
// 車で高山から横浜へ（中部縦貫道・長野道・中央道のあたり）
const CAR_TAKAYAMA_TO_HOME = [p(36.1408, 137.2522), p(36.2381, 137.972), p(36.04, 138.11), p(35.66, 138.57), p(35.66, 139.33), p(35.4658, 139.6223)];

export const SAMPLE_TRIPS: Trip[] = [
  { id: "sample-hokuriku", name: "北陸旅行", status: "planning", origin: HOME, when: "11 月の連休" },
  { id: "sample-kyushu", name: "九州旅行", status: "visited", origin: HOME, when: "2026 年 9 月" },
  { id: "sample-kyoto-nara", name: "京都・奈良旅行", status: "planning", origin: HOME, when: null },
];

export const SAMPLE_PLANS: Plan[] = [
  {
    id: "sample-hokuriku-train",
    tripId: "sample-hokuriku",
    name: "電車＋レンタカー",
    status: "draft",
    days: [
      {
        spots: [KENROKUEN],
        legs: [{ from: HOME.name, to: "金沢", mode: "train", minutes: 160, yen: 14000, source: "ai_estimate", path: TRAIN_HOME_TO_KANAZAWA }],
        lodging: KANAZAWA,
      },
      {
        spots: [SHIRAKAWAGO, TAKAYAMA],
        legs: [
          { from: "金沢", to: "白川郷", mode: "rental_car", minutes: 75, yen: 6000, source: "ai_estimate", path: CAR_KANAZAWA_TO_SHIRAKAWAGO },
          { from: "白川郷", to: "高山", mode: "rental_car", minutes: 55, yen: 4000, source: "ai_estimate", path: CAR_SHIRAKAWAGO_TO_TAKAYAMA },
        ],
        lodging: { ...TAKAYAMA, hotel: { name: "（見本）高山の宿", url: "https://www.google.com/maps/search/?api=1&query=%E9%AB%98%E5%B1%B1+%E6%97%85%E9%A4%A8" } },
      },
      {
        spots: [],
        legs: [{ from: "高山", to: HOME.name, mode: "train", minutes: 250, yen: 18000, source: "ai_estimate", path: TRAIN_TAKAYAMA_TO_HOME }],
        lodging: null,
      },
    ],
  },
  {
    id: "sample-hokuriku-car",
    tripId: "sample-hokuriku",
    name: "自家用車",
    status: "draft",
    days: [
      {
        spots: [KENROKUEN],
        legs: [{ from: HOME.name, to: "金沢", mode: "car", minutes: 330, yen: 11000, source: "ai_estimate", path: CAR_HOME_TO_KANAZAWA }],
        lodging: KANAZAWA,
      },
      {
        spots: [SHIRAKAWAGO, TAKAYAMA],
        legs: [
          { from: "金沢", to: "白川郷", mode: "car", minutes: 75, yen: 3000, source: "ai_estimate", path: CAR_KANAZAWA_TO_SHIRAKAWAGO },
          { from: "白川郷", to: "高山", mode: "car", minutes: 55, yen: 2000, source: "ai_estimate", path: CAR_SHIRAKAWAGO_TO_TAKAYAMA },
        ],
        lodging: TAKAYAMA,
      },
      {
        spots: [],
        legs: [{ from: "高山", to: HOME.name, mode: "car", minutes: 300, yen: 12000, source: "ai_estimate", path: CAR_TAKAYAMA_TO_HOME }],
        lodging: null,
      },
    ],
  },
  {
    id: "sample-kyushu-plane",
    tripId: "sample-kyushu",
    name: "飛行機＋レンタカー",
    status: "decided",
    days: [
      {
        spots: [spot("太宰府", 33.5215, 130.5349)],
        legs: [
          { from: HOME.name, to: "福岡", mode: "plane", minutes: 150, yen: 25000, source: "ai_estimate", path: [p(35.4658, 139.6223), p(33.5859, 130.4507)] },
          { from: "福岡", to: "太宰府", mode: "rental_car", minutes: 40, yen: 3000, source: "ai_estimate", path: [p(33.5859, 130.4507), p(33.55, 130.5), p(33.5215, 130.5349)] },
        ],
        lodging: spot("福岡", 33.5902, 130.4207),
      },
      {
        spots: [spot("阿蘇", 32.8842, 131.104)],
        legs: [{ from: "福岡", to: "阿蘇", mode: "rental_car", minutes: 150, yen: 6000, source: "ai_estimate", path: [p(33.5902, 130.4207), p(33.2, 130.6), p(32.8, 130.8), p(32.8842, 131.104)] }],
        lodging: spot("阿蘇", 32.8842, 131.104),
      },
      {
        spots: [spot("別府", 33.2846, 131.4914)],
        legs: [{ from: "阿蘇", to: "別府", mode: "rental_car", minutes: 120, yen: 5000, source: "ai_estimate", path: [p(32.8842, 131.104), p(33.1, 131.3), p(33.2846, 131.4914)] }],
        lodging: spot("別府", 33.2846, 131.4914),
      },
      {
        spots: [],
        legs: [
          { from: "別府", to: "大分空港", mode: "rental_car", minutes: 45, yen: 2000, source: "ai_estimate", path: [p(33.2846, 131.4914), p(33.4, 131.6), p(33.4794, 131.7372)] },
          { from: "大分空港", to: HOME.name, mode: "plane", minutes: 180, yen: 26000, source: "ai_estimate", path: [p(33.4794, 131.7372), p(35.4658, 139.6223)] },
        ],
        lodging: null,
      },
    ],
  },
  {
    id: "sample-kyoto-nara-train",
    tripId: "sample-kyoto-nara",
    name: "電車",
    status: "decided",
    days: [
      {
        spots: [spot("伏見稲荷", 34.9671, 135.7727)],
        legs: [{ from: HOME.name, to: "京都", mode: "train", minutes: 140, yen: 14000, source: "ai_estimate", path: [p(35.4658, 139.6223), p(35.5076, 139.6175), p(34.9719, 138.389), p(35.1709, 136.8815), p(34.9858, 135.7588)] }],
        lodging: spot("京都", 34.9858, 135.7588),
      },
      {
        spots: [spot("奈良公園", 34.685, 135.843)],
        legs: [
          { from: "京都", to: "奈良", mode: "train", minutes: 50, yen: 800, source: "ai_estimate", path: [p(34.9858, 135.7588), p(34.85, 135.78), p(34.6809, 135.8197)] },
          { from: "奈良", to: HOME.name, mode: "train", minutes: 180, yen: 15000, source: "ai_estimate", path: [p(34.6809, 135.8197), p(34.9858, 135.7588), p(35.1709, 136.8815), p(34.9719, 138.389), p(35.5076, 139.6175), p(35.4658, 139.6223)] },
        ],
        lodging: null,
      },
    ],
  },
];

export const SAMPLE_TRANSPORT_OPTIONS: TransportOption[] = [
  { id: "a", label: "電車＋レンタカー", modes: ["train", "rental_car"], minutes: 540, yen: 42000, source: "ai_estimate" },
  { id: "b", label: "自宅から自家用車", modes: ["car"], minutes: 780, yen: 28000, source: "ai_estimate" },
  { id: "c", label: "飛行機＋レンタカー", modes: ["plane", "rental_car"], minutes: 480, yen: 61000, source: "ai_estimate" },
];
