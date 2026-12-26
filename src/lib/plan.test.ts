import { describe, expect, it } from "vitest";
import {
  formatRating,
  lodgingPosition,
  planPoints as planPointsForHotel,
  comparisonHeaders,
  comparisonRows,
  daySummary,
  formatDuration,
  formatLength,
  formatYen,
  lodgingAreas,
  mainPlanOf,
  planPoints,
  planTotals,
  planTransportLabel,
  transportLabel,
  type Plan,
  type Trip,
} from "./plan";
import { SAMPLE_PLANS, SAMPLE_TRIPS } from "./plan-sample";

const at = { lat: 0, lng: 0 };

const trip: Trip = { id: "t1", name: "北陸旅行", status: "planning", origin: { name: "自宅", lat: 35, lng: 139 }, when: null };

const plan: Plan = {
  id: "p1",
  tripId: "t1",
  name: "電車＋レンタカー",
  status: "draft",
  days: [
    {
      spots: [{ name: "兼六園", lat: 36.5, lng: 136.6 }],
      legs: [{ from: "自宅", to: "金沢", mode: "train", minutes: 160, yen: 14000, source: "ai_estimate", path: [at, at] }],
      lodging: { name: "金沢", lat: 36.6, lng: 136.6 },
    },
    {
      spots: [],
      legs: [
        { from: "金沢", to: "白川郷", mode: "rental_car", minutes: 75, yen: 6000, source: "ai_estimate", path: [at, at] },
        { from: "白川郷", to: "高山", mode: "rental_car", minutes: 55, yen: 4000, source: "ai_estimate", path: [at, at] },
      ],
      lodging: { name: "高山", lat: 36.1, lng: 137.2, hotel: { name: "高山の宿", url: "https://example.com" } },
    },
    {
      spots: [],
      legs: [{ from: "高山", to: "自宅", mode: "train", minutes: 250, yen: 18000, source: "ai_estimate", path: [at, at] }],
      lodging: null,
    },
  ],
};

describe("formatDuration", () => {
  it("時間と分を、5 分単位で出す", () => {
    expect(formatDuration(160)).toBe("約 2 時間 40 分");
    expect(formatDuration(162)).toBe("約 2 時間 40 分");
    expect(formatDuration(180)).toBe("約 3 時間");
    expect(formatDuration(45)).toBe("約 45 分");
  });
});

describe("formatYen", () => {
  it("1 万円以上は万円で、小数 1 桁まで", () => {
    expect(formatYen(42000)).toBe("約 4.2 万円");
    expect(formatYen(10000)).toBe("約 1 万円");
  });
  it("1 万円未満は 100 円単位で", () => {
    expect(formatYen(8040)).toBe("約 8,000 円");
  });
});

describe("formatLength", () => {
  it("泊数と日数", () => {
    expect(formatLength(3)).toBe("2 泊 3 日");
    expect(formatLength(1)).toBe("日帰り");
  });
});

describe("planTotals", () => {
  it("すべての区間の時間と費用を足す", () => {
    expect(planTotals(plan)).toEqual({ minutes: 540, yen: 42000 });
  });
});

describe("transportLabel", () => {
  it("出てきた順に、重ねずに並べる", () => {
    expect(transportLabel(["train", "rental_car", "rental_car", "train"])).toBe("電車＋レンタカー");
    expect(planTransportLabel(plan)).toBe("電車＋レンタカー");
  });
});

describe("lodgingAreas", () => {
  it("宿を選んだ日は宿の名前、ほかは地域", () => {
    expect(lodgingAreas(plan)).toBe("金沢・高山の宿");
  });
  it("泊まらなければ「なし」", () => {
    expect(lodgingAreas({ ...plan, days: [plan.days[2]] })).toBe("なし");
  });
});

describe("daySummary", () => {
  it("1 日目は出発地点から始める", () => {
    expect(daySummary(trip, plan, 0)).toBe("自宅 → 金沢（電車 約 2 時間 40 分）・ 金沢泊");
  });
  it("2 日目からは、前の日に泊まった場所から始める", () => {
    expect(daySummary(trip, plan, 1)).toBe("金沢 → 白川郷 → 高山（レンタカー 約 2 時間 10 分）・ 高山泊");
  });
  it("最終日は泊まらない", () => {
    expect(daySummary(trip, plan, 2)).toBe("高山 → 自宅（電車 約 4 時間 10 分）");
  });
});

describe("comparisonRows", () => {
  it("5 つの項目を、プランの順に並べる", () => {
    const car: Plan = {
      ...plan,
      id: "p2",
      days: plan.days.map((d) => ({ ...d, legs: d.legs.map((l) => ({ ...l, mode: "car" as const, yen: l.yen / 2 })) })),
    };
    expect(comparisonRows([plan, car])).toEqual([
      { label: "日数", values: ["2 泊 3 日", "2 泊 3 日"] },
      { label: "交通手段", values: ["電車＋レンタカー", "自家用車"] },
      { label: "移動時間", values: ["約 9 時間", "約 9 時間"] },
      { label: "費用（目安）", values: ["約 4.2 万円", "約 2.1 万円"] },
      { label: "泊まる地域", values: ["金沢・高山の宿", "金沢・高山の宿"] },
    ]);
  });
});

describe("comparisonHeaders", () => {
  const kyushuTrip: Trip = { ...trip, id: "t2", name: "九州旅行" };
  const car: Plan = { ...plan, id: "p2", name: "自家用車" };
  const kyushu: Plan = { ...plan, id: "p3", tripId: "t2", name: "飛行機＋レンタカー" };

  it("同じ旅行のプランどうしなら、プランの名前だけ", () => {
    expect(comparisonHeaders([trip, kyushuTrip], [plan, car])).toEqual(["電車＋レンタカー", "自家用車"]);
  });
  it("旅行をまたぐなら、旅行の名前も付ける", () => {
    expect(comparisonHeaders([trip, kyushuTrip], [plan, kyushu])).toEqual(["北陸旅行 ／ 電車＋レンタカー", "九州旅行 ／ 飛行機＋レンタカー"]);
  });
});

describe("mainPlanOf", () => {
  const car: Plan = { ...plan, id: "p2", name: "自家用車" };
  it("決定したプランがあれば、それを返す", () => {
    expect(mainPlanOf("t1", [plan, { ...car, status: "decided" }])?.id).toBe("p2");
  });
  it("決定したプランがなければ、最初のプラン", () => {
    expect(mainPlanOf("t1", [plan, car])?.id).toBe("p1");
  });
  it("その旅行のプランがなければ null", () => {
    expect(mainPlanOf("t9", [plan, car])).toBeNull();
  });
});

describe("planPoints", () => {
  it("出発地点・回る場所・経路の点・泊まる場所を集める", () => {
    const points = planPoints(trip, plan);
    expect(points[0]).toEqual({ lat: 35, lng: 139 });
    expect(points).toContainEqual({ lat: 36.5, lng: 136.6 });
    expect(points).toContainEqual({ lat: 36.1, lng: 137.2 });
  });
});

describe("SAMPLE_PLANS", () => {
  it("どのプランも、見本の旅行のどれかに入っている", () => {
    for (const p of SAMPLE_PLANS) expect(SAMPLE_TRIPS.map((t) => t.id)).toContain(p.tripId);
  });
  it("どの区間も、経路の点を 2 つ以上持つ", () => {
    for (const p of SAMPLE_PLANS) for (const d of p.days) for (const l of d.legs) expect(l.path.length).toBeGreaterThanOrEqual(2);
  });
  it("最終日だけ泊まらない", () => {
    for (const p of SAMPLE_PLANS) {
      expect(p.days[p.days.length - 1].lodging).toBeNull();
      for (const d of p.days.slice(0, -1)) expect(d.lodging).not.toBeNull();
    }
  });
});

describe("formatRating", () => {
  it("評価と件数を「★4.3（1,234 件）」の形にする", () => {
    expect(formatRating(4.25, 1234)).toBe("★4.3（1,234 件）");
    expect(formatRating(4, null)).toBe("★4.0");
    expect(formatRating(null, 10)).toBe("評価なし");
  });
});

describe("lodgingPosition", () => {
  const area = { name: "金沢駅", lat: 36.578, lng: 136.648 };

  it("宿を選んでいて位置が分かれば、宿の位置", () => {
    expect(lodgingPosition({ ...area, hotel: { name: "宿", url: "https://maps.google.com/", lat: 36.57, lng: 136.65 } })).toEqual({ lat: 36.57, lng: 136.65 });
  });

  it("宿がない・宿の位置がなければ、泊まる地域の位置", () => {
    expect(lodgingPosition(area)).toEqual({ lat: 36.578, lng: 136.648 });
    expect(lodgingPosition({ ...area, hotel: { name: "宿", url: "https://maps.google.com/" } })).toEqual({ lat: 36.578, lng: 136.648 });
  });
});

describe("planPoints（選んだ宿）", () => {
  it("宿の位置が分かれば、地図を合わせる点に入れる", () => {
    const origin = { name: "横浜駅", lat: 35.46, lng: 139.62 };
    const trip = { id: "t", name: "北陸旅行", status: "planning" as const, origin, when: null };
    const lodging = { name: "金沢駅", lat: 36.578, lng: 136.648, hotel: { name: "宿", url: "https://maps.google.com/", lat: 36.57, lng: 136.65 } };
    const plan = { id: "p", tripId: "t", name: "電車", status: "draft" as const, days: [{ spots: [], legs: [], lodging }] };
    expect(planPointsForHotel(trip, plan)).toEqual([
      { lat: 35.46, lng: 139.62 },
      { lat: 36.578, lng: 136.648 },
      { lat: 36.57, lng: 136.65 },
    ]);
  });
});
