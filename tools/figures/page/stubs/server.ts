import { SAMPLE_PLANS, SAMPLE_TRIPS } from "@/lib/plan-sample";

// サーバーでしか動かないファイル（make.mjs の SERVER_FILES）の代わり。見本のデータを返し、何も保存しない。

const nothing = async () => ({});
export {
  nothing as addSavedPage,
  nothing as updateSavedPage,
  nothing as deleteSavedPage,
  nothing as tagSavedPages,
  nothing as signOut,
  nothing as saveHome,
  nothing as changePassword,
  nothing as deleteTripAction,
  nothing as setPlanStatusAction,
};

export const requireUser = async () => ({ user: { email: "user@example.com" }, supabase: {} });

function page(id: string, title: string, pageTitle: string, tags: string[], relatedPlaces: string[], comment = "") {
  return {
    id,
    url: `https://example.com/${id}`,
    title,
    page_title: pageTitle,
    tags,
    related_places: relatedPlaces,
    comment,
    tagged_at: tags.length > 0 ? "2026-01-01" : null,
    lat: 36,
    lng: 137,
    image_urls: [],
    created_at: "2026-01-01",
    updated_at: "2026-01-01",
  };
}
const PAGES = [
  page("takayama", "高山", "例の旅行記事: 高山の古い町並みと朝市", ["秋", "温泉", "町歩き"], ["三町", "宮川朝市"], "秋に行きたい。宿は駅の近く"),
  page("kanazawa", "金沢", "例の旅行記事: 兼六園の歩き方", ["通年", "庭園"], ["兼六園", "ひがし茶屋街"]),
  page("nikko", "日光", "例の旅行記事: 日光の紅葉", [], ["中禅寺湖"]),
];
export const listSavedPages = async () => PAGES;
export const getSavedPage = async () => PAGES[0];
export const loadKnownTags = async () => ["春", "夏", "秋", "冬", "通年", "温泉", "ハイキング", "町歩き", "庭園", "美術館"];

export const listTrips = async () => SAMPLE_TRIPS.slice(0, 2);
export const listAllPlans = async () => SAMPLE_PLANS;

export const getHome = async () => ({ name: "横浜駅" });
export const MAX_HOME_NAME = 50;
