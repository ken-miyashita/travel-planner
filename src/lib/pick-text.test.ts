import { expect, it } from "vitest";
import { pickLodgingText, pickTransportText } from "./pick-text";

it("交通案カード: 印と名前を入れる", () => {
  expect(pickTransportText({ id: "a", label: "電車＋レンタカー", modes: ["train", "rental_car"], minutes: 300, yen: 30000, source: "ai_estimate" }, "A")).toBe(
    "A の「電車＋レンタカー」にする",
  );
});

it("宿の候補カード: 何日目の宿かと、番号と名前を入れる", () => {
  const option = { placeId: "x", name: "旅館かなざわ", rating: 4, ratingCount: 10, url: "https://maps.google.com/", lat: 36.5, lng: 136.6 };
  expect(pickLodgingText(option, 2, 1)).toBe("1 日目の宿は、2 番の「旅館かなざわ」にする");
});
