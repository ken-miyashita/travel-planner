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

export function isPrivateAddress(ip: string): boolean {
  if (ip.includes(":")) {
    // URL は [::ffff:127.0.0.1] を [::ffff:7f00:1] に書き換えるので、文字列の形ではなく中身の数で確かめる
    const w = parseIPv6(ip);
    if (!w) return true; // 読めないアドレスには接続しない
    const embeddedV4 = () => `${w[6] >> 8}.${w[6] & 0xff}.${w[7] >> 8}.${w[7] & 0xff}`;
    if (w.slice(0, 5).every((x) => x === 0)) {
      if (w[5] === 0xffff) return isPrivateAddress(embeddedV4()); // ::ffff:a.b.c.d（IPv4 射影アドレス）
      if (w[5] === 0) return w[6] === 0 || isPrivateAddress(embeddedV4()); // ::、::1、::a.b.c.d（古い IPv4 互換アドレス）
    }
    if (w[0] === 0x64 && w[1] === 0xff9b && w.slice(2, 6).every((x) => x === 0)) return isPrivateAddress(embeddedV4()); // NAT64
    return (
      (w[0] & 0xfe00) === 0xfc00 || // fc00::/7 ユニークローカル
      (w[0] & 0xffc0) === 0xfe80 || // fe80::/10 リンクローカル
      (w[0] & 0xff00) === 0xff00 // ff00::/8 マルチキャスト
    );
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

// IPv6 のアドレスを 16 ビットずつ 8 つの数にする。末尾が a.b.c.d の形でも読む。読めなければ null。
function parseIPv6(ip: string): number[] | null {
  let s = ip.toLowerCase().split("%")[0]; // ゾーン ID（fe80::1%en0 の %en0）は外す
  const lastColon = s.lastIndexOf(":");
  const tail = s.slice(lastColon + 1);
  if (tail.includes(".")) {
    const p = tail.split(".").map(Number);
    if (p.length !== 4 || p.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return null;
    s = `${s.slice(0, lastColon + 1)}${((p[0] << 8) | p[1]).toString(16)}:${((p[2] << 8) | p[3]).toString(16)}`;
  }
  const halves = s.split("::");
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(":") : [];
  const rest = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  const missing = 8 - head.length - rest.length;
  if (halves.length === 1 ? missing !== 0 : missing < 1) return null;
  const words = [...head, ...Array<string>(halves.length === 2 ? missing : 0).fill("0"), ...rest].map((x) =>
    /^[0-9a-f]{1,4}$/.test(x) ? parseInt(x, 16) : NaN,
  );
  return words.some(Number.isNaN) ? null : words;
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
