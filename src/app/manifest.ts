import type { MetadataRoute } from "next";
import { SHARE_PATH } from "@/lib/share-target";

// アプリの情報。スマホのホーム画面に追加でき、Android の「共有」の送り先に出るようにする。
// ブラウザはログインの cookie なしで読むので、proxy.ts のログイン転送の対象外にしている。個人の情報は入れない
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "旅行プランナー",
    short_name: "旅行プランナー",
    description: "行きたい場所を貯めて地図で眺める",
    lang: "ja",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#ffffff",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    // 開くだけで、保存はしない（本人が確かめてから保存する）
    share_target: { action: SHARE_PATH, method: "GET", params: { title: "title", text: "text", url: "url" } },
  };
}
