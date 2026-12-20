import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { parse } from "node-html-parser";

export type PageContent = {
  pageTitle: string | null;
  text: string;
  imageUrls: string[];
};

const MAX_HTML_BYTES = 3_000_000;
const MAX_TEXT_CHARS = 30_000; // 保存する本文の上限。旅行記事なら普通はこれより短い
const MAX_IMAGES = 6;
const MAX_REDIRECTS = 3;

// 保存したページを取ってきて、タイトル・本文・写真の URL を取り出す。
// サーバーから任意の URL を取りに行くので、社内ネットワークなどの内部アドレスには行かないようにする。
export async function fetchPage(url: string): Promise<PageContent> {
  const html = await fetchHtml(url);
  return extract(html, url);
}

async function fetchHtml(startUrl: string): Promise<string> {
  let url = startUrl;
  for (let i = 0; i <= MAX_REDIRECTS; i++) {
    await assertPublicHost(url);
    const res = await fetch(url, {
      redirect: "manual",
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
      headers: { "user-agent": "Mozilla/5.0 (compatible; travel-planner)", accept: "text/html" },
    });
    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
      url = new URL(res.headers.get("location")!, url).toString();
      continue;
    }
    if (!res.ok) throw new Error(`ページを取得できませんでした（HTTP ${res.status}）`);
    const type = res.headers.get("content-type") ?? "";
    if (!type.includes("html")) throw new Error("HTML のページではありません");
    const buf = await res.arrayBuffer();
    if (buf.byteLength > MAX_HTML_BYTES) throw new Error("ページが大きすぎます");
    return new TextDecoder("utf-8").decode(buf);
  }
  throw new Error("リダイレクトが多すぎます");
}

async function assertPublicHost(url: string) {
  const u = new URL(url);
  if (u.protocol !== "http:" && u.protocol !== "https:") throw new Error("http / https 以外の URL です");
  const host = u.hostname.replace(/^\[|\]$/g, "");
  const addresses = isIP(host) ? [{ address: host }] : await lookup(host, { all: true });
  for (const { address } of addresses) {
    if (isPrivateAddress(address)) throw new Error("内部ネットワークのアドレスには接続しません");
  }
}

function isPrivateAddress(ip: string): boolean {
  if (ip.includes(":")) {
    const v = ip.toLowerCase();
    if (v.startsWith("::ffff:")) return isPrivateAddress(v.slice(7));
    return v === "::1" || v === "::" || v.startsWith("fc") || v.startsWith("fd") || v.startsWith("fe80");
  }
  const [a, b] = ip.split(".").map(Number);
  return (
    a === 10 || a === 127 || a === 0 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 100 && b >= 64 && b <= 127)
  );
}

function extract(html: string, baseUrl: string): PageContent {
  const root = parse(html);
  const meta = (selector: string) => root.querySelector(selector)?.getAttribute("content")?.trim() || null;

  const pageTitle = meta('meta[property="og:title"]') ?? (root.querySelector("title")?.text.trim() || null);

  const images: string[] = [];
  const addImage = (src: string | null | undefined) => {
    if (!src || src.startsWith("data:")) return;
    try {
      const abs = new URL(src, baseUrl);
      if (abs.protocol !== "https:" && abs.protocol !== "http:") return;
      if (/\.(svg|gif|ico)(\?|$)/i.test(abs.pathname)) return; // アイコンやロゴを避ける
      const s = abs.toString();
      if (!images.includes(s)) images.push(s);
    } catch {
      // 壊れた URL は無視
    }
  };
  addImage(meta('meta[property="og:image"]'));
  const body = root.querySelector("article") ?? root.querySelector("main") ?? root.querySelector("body") ?? root;
  for (const img of body.querySelectorAll("img")) {
    if (images.length >= MAX_IMAGES) break;
    const width = Number(img.getAttribute("width") ?? "0");
    if (width && width < 200) continue; // 小さな画像（アイコンなど）は飛ばす
    addImage(img.getAttribute("src") ?? img.getAttribute("data-src"));
  }

  body.querySelectorAll("script, style, noscript, nav, header, footer, aside, form, iframe, svg").forEach((el) => el.remove());
  const text = body.structuredText
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join("\n")
    .slice(0, MAX_TEXT_CHARS);

  return { pageTitle, text, imageUrls: images.slice(0, MAX_IMAGES) };
}
