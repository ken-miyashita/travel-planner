// 旅行とプランの形と、画面に出すための計算（docs/plan-develop-interactive-planning.md）。
// 2 段に分ける。旅行（Trip）は「北陸旅行」のような旅行そのもの。プラン（Plan）は、その旅行の
// 回り方の案（「電車＋レンタカー」「自家用車」）。1 つの旅行に、プランをいくつも作って比べる。
// 呼び名とコードの名前は docs/ui-components.md の「データの名前」に合わせる。
// 画面からもサーバーからも使うので、ブラウザの API には触れない。

export type LatLng = { lat: number; lng: number };

// 交通手段。経路の線の形は plan-route.ts の legStyle で決める
export type TransportMode = "car" | "rental_car" | "train" | "plane";

// プランの状態: 検討中・決定。旅行の中で 1 つを決定にする
export type PlanStatus = "draft" | "decided";

// 旅行の状態: 計画中・行った
export type TripStatus = "planning" | "visited";

// 値の出どころ。今は AI の見積もり。あとで経路のサービスの値に置き換えられるように残す
export type ValueSource = "ai_estimate" | "routes_api" | "transit_service";

// 経路の線をどこから求めたか（段階 4）。求められなかった区間は、出発と到着を結ぶ直線にする
export type PathSource = "routes_api" | "transitous" | "straight";

// 地点（自宅・回る場所・駅や空港など）
export type Spot = LatLng & { name: string };

// 移動の 1 区間
export type Leg = {
  from: string;
  to: string;
  mode: TransportMode;
  minutes: number; // 移動時間の目安
  yen: number; // 費用の目安
  source: ValueSource;
  path: LatLng[]; // 地図に描く線の点。出発と到着を含む
  pathSource?: PathSource; // 線をどこから求めたか。段階 4 より前に保存したプランにはない（直線）
};

// 選んだ宿。名前とリンク（Google マップのその宿のページ）は Places API から読んだ値。
// 位置と Places の ID は段階 5 から入れる（見本や、それより前のデータにはない）
export type Hotel = { name: string; url: string; placeId?: string; lat?: number; lng?: number };

// 泊まる場所。まず地域だけを決め、宿を選んだら hotel を入れる
export type Lodging = Spot & { hotel?: Hotel };

// 宿の候補（会話欄の宿の候補カード・地図の宿の候補マーク）
export type LodgingOption = LatLng & {
  placeId: string;
  name: string;
  rating: number | null; // Google マップの評価（1〜5）
  ratingCount: number | null; // 評価の件数
  url: string; // Google マップのその宿のページ
};

// 宿マークを置く位置。宿を選んでいて位置が分かれば宿の位置、そうでなければ泊まる地域
export function lodgingPosition(lodging: Lodging): LatLng {
  const h = lodging.hotel;
  return h && h.lat != null && h.lng != null ? { lat: h.lat, lng: h.lng } : { lat: lodging.lat, lng: lodging.lng };
}

// プランの 1 日分
export type PlanDay = {
  spots: Spot[]; // その日に回る場所（順番どおり）
  legs: Leg[];
  lodging: Lodging | null; // 最終日は null
};

export type Trip = {
  id: string;
  name: string; // 「北陸旅行」
  status: TripStatus;
  origin: Spot; // 出発地点（ふつうは自宅。「今回は大阪駅から」ならその旅行だけ変える）
  when: string | null; // 日付や時期（「11 月の連休」など）。決まっていなければ null
  places?: string[]; // 回りたい場所（見本の旅行にはない）
};

// 開いている旅行。アプリ全体で 1 つだけ。下書きは、行き先が決まる前の、まだ保存していない旅行
export type OpenTrip = { kind: "none" } | { kind: "draft" } | { kind: "trip"; tripId: string };

export type Plan = {
  id: string;
  tripId: string; // どの旅行の案か
  name: string; // 「電車＋レンタカー」
  status: PlanStatus;
  days: PlanDay[];
};

// 交通手段の案（会話欄の交通案カード）
export type TransportOption = {
  id: string;
  label: string; // 「電車＋レンタカー」など
  modes: TransportMode[];
  minutes: number;
  yen: number;
  source: ValueSource;
};

export const TRANSPORT_MODE_LABEL: Record<TransportMode, string> = {
  car: "自家用車",
  rental_car: "レンタカー",
  train: "電車",
  plane: "飛行機",
};

export const PLAN_STATUS_LABEL: Record<PlanStatus, string> = {
  draft: "検討中",
  decided: "決定",
};

export const TRIP_STATUS_LABEL: Record<TripStatus, string> = {
  planning: "計画中",
  visited: "行った",
};

export const VALUE_SOURCE_LABEL: Record<ValueSource, string> = {
  ai_estimate: "AI の見積もり",
  routes_api: "経路のサービス",
  transit_service: "経路のサービス",
};

// 「約 2 時間 40 分」。5 分単位に丸める
export function formatDuration(minutes: number): string {
  const m = Math.max(0, Math.round(minutes / 5) * 5);
  const h = Math.floor(m / 60);
  const rest = m % 60;
  if (h === 0) return `約 ${rest} 分`;
  if (rest === 0) return `約 ${h} 時間`;
  return `約 ${h} 時間 ${rest} 分`;
}

// 「約 4.2 万円」「約 8,000 円」
export function formatYen(yen: number): string {
  if (yen >= 10000) {
    const man = Math.round(yen / 1000) / 10;
    return `約 ${man} 万円`;
  }
  const rounded = Math.round(yen / 100) * 100;
  return `約 ${rounded.toLocaleString("ja-JP")} 円`;
}

// 「2 泊 3 日」「日帰り」
export function formatLength(days: number): string {
  if (days <= 1) return "日帰り";
  return `${days - 1} 泊 ${days} 日`;
}

export function planTotals(plan: Plan): { minutes: number; yen: number } {
  let minutes = 0;
  let yen = 0;
  for (const day of plan.days) {
    for (const leg of day.legs) {
      minutes += leg.minutes;
      yen += leg.yen;
    }
  }
  return { minutes, yen };
}

// 使う交通手段を、出てきた順に重ねずに並べる。「電車＋レンタカー」
export function transportLabel(modes: TransportMode[]): string {
  return [...new Set(modes)].map((m) => TRANSPORT_MODE_LABEL[m]).join("＋");
}

export function planTransportLabel(plan: Plan): string {
  return transportLabel(plan.days.flatMap((d) => d.legs.map((l) => l.mode)));
}

// 泊まる地域を並べる。「金沢・高山」
export function lodgingAreas(plan: Plan): string {
  const areas = plan.days.flatMap((d) => (d.lodging ? [d.lodging.hotel?.name ?? d.lodging.name] : []));
  return areas.length ? areas.join("・") : "なし";
}

// プランカードに出す、日ごとの 1 行の要約。「自宅 → 金沢（電車 約 2 時間 40 分）・ 金沢泊」
export function daySummary(trip: Trip, plan: Plan, dayIndex: number): string {
  const day = plan.days[dayIndex];
  const start = dayIndex === 0 ? trip.origin.name : (plan.days[dayIndex - 1].lodging?.name ?? trip.origin.name);
  const names = [start];
  for (const leg of day.legs) if (names[names.length - 1] !== leg.to) names.push(leg.to);
  const route = names.join(" → ");
  const modes = transportLabel(day.legs.map((l) => l.mode));
  const minutes = day.legs.reduce((sum, l) => sum + l.minutes, 0);
  const move = day.legs.length ? `（${modes} ${formatDuration(minutes)}）` : "";
  // 「（…）」のあとは空けずに「・」を続ける
  const stay = day.lodging ? `${move ? "" : " "}・ ${day.lodging.name}泊` : "";
  return `${route}${move}${stay}`;
}

// 比較表の列の見出し。同じ旅行の中ならプランの名前だけ、旅行をまたぐなら旅行の名前も付ける
export function comparisonHeaders(trips: Trip[], plans: Plan[]): string[] {
  const sameTrip = new Set(plans.map((p) => p.tripId)).size <= 1;
  return plans.map((p) => {
    if (sameTrip) return p.name;
    const trip = trips.find((t) => t.id === p.tripId);
    return trip ? `${trip.name} ／ ${p.name}` : p.name;
  });
}

// 比較表の行。左の列が項目名、そのあとにプランごとの値
export type ComparisonRow = { label: string; values: string[] };

export function comparisonRows(plans: Plan[]): ComparisonRow[] {
  const totals = plans.map(planTotals);
  return [
    { label: "日数", values: plans.map((p) => formatLength(p.days.length)) },
    { label: "交通手段", values: plans.map(planTransportLabel) },
    { label: "移動時間", values: totals.map((t) => formatDuration(t.minutes)) },
    { label: "費用（目安）", values: totals.map((t) => formatYen(t.yen)) },
    { label: "泊まる地域", values: plans.map(lodgingAreas) },
  ];
}

// 旅行のプランのうち、決定したもの。なければ最初のもの
export function mainPlanOf(tripId: string, plans: Plan[]): Plan | null {
  const own = plans.filter((p) => p.tripId === tripId);
  return own.find((p) => p.status === "decided") ?? own[0] ?? null;
}

// プランの経路に出てくる地点を、地図の表示範囲を決めるために集める
export function planPoints(trip: Trip, plan: Plan): LatLng[] {
  const points: LatLng[] = [trip.origin];
  for (const day of plan.days) {
    points.push(...day.spots);
    for (const leg of day.legs) points.push(...leg.path);
    if (day.lodging) {
      points.push(day.lodging);
      // 宿を選んでいれば、宿マークの位置も入るようにする
      if (day.lodging.hotel?.lat != null) points.push(lodgingPosition(day.lodging));
    }
  }
  return points.map(({ lat, lng }) => ({ lat, lng }));
}

// 宿の評価の表示。「★4.3（1,234 件）」。評価がなければ「評価なし」
export function formatRating(rating: number | null, count: number | null): string {
  if (rating == null) return "評価なし";
  const stars = `★${rating.toFixed(1)}`;
  return count != null ? `${stars}（${count.toLocaleString("ja-JP")} 件）` : stars;
}
