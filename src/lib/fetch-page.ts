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
  const addImage = (src: string | null | undefined, hint = "") => {
    if (!src || src.startsWith("data:")) return;
    try {
      const abs = new URL(src, baseUrl);
      if (abs.protocol !== "https:" && abs.protocol !== "http:") return;
      if (/\.(svg|gif|ico|bmp)(\?|$)/i.test(abs.pathname)) return; // アイコンやロゴを避ける
      if (looksLikeNonPhoto(`${decodeURIComponent(abs.pathname)} ${hint}`)) return; // QR コード・イラスト・ロゴなどを避ける
      const s = abs.toString();
      if (!images.includes(s)) images.push(s);
    } catch {
      // 壊れた URL は無視
    }
  };
  addImage(meta('meta[property="og:image"]'));
  root.querySelectorAll(NOISE_TAGS).forEach((el) => el.remove());
  const body = pickMainContent(root);
  removeNoiseBlocks(body);
  // 写真を CSS の background-image で出しているページ（スライドショーなど）。リンクの中のもの（関連記事のカードなど）は除く
  for (const el of body.querySelectorAll('[style*="url("]')) {
    if (images.length >= MAX_IMAGES) break;
    if (el.tagName === "IMG" || el.closest("a")) continue;
    const m = /background(?:-image)?\s*:[^;]*?url\(\s*(?:"([^"]+)"|'([^']+)'|([^)\s"']+))\s*\)/i.exec(el.getAttribute("style") ?? "");
    const hint = ["class", "id", "title"].map((a) => el.getAttribute(a) ?? "").join(" ");
    addImage(m && (m[1] ?? m[2] ?? m[3]), hint);
  }
  for (const img of body.querySelectorAll("img")) {
    if (images.length >= MAX_IMAGES) break;
    const width = Number(img.getAttribute("width") ?? "0");
    const height = Number(img.getAttribute("height") ?? "0");
    // 小さな画像（アイコンなど）は飛ばす。ただし、100px 以上で、写真の説明（alt）がある画像は、
    // 一覧のサムネイルとして写真を出しているページ（width="100" など。CSS で大きく見せる）なので残す
    const isSmall = (width && width < 200) || (height && height < 150);
    const hasCaption = (img.getAttribute("alt") ?? "").trim().length >= 2;
    const isThumbnail = hasCaption && (!width || width >= 100) && (!height || height >= 100);
    if (isSmall && !isThumbnail) continue;
    const hint = ["alt", "class", "id", "title"].map((a) => img.getAttribute(a) ?? "").join(" ");
    // 遅延読み込みのページは、src に空の画像（img-blank.gif など）を入れ、本物の URL を data-src などに入れる。先にそちらを見る
    const lazy = ["data-src", "data-lazy-src", "data-original"].map((a) => img.getAttribute(a)).find((v) => v?.trim());
    addImage(lazy ?? img.getAttribute("src"), hint);
  }

  const text = body.structuredText
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join("\n")
    .slice(0, MAX_TEXT_CHARS);

  return { pageTitle, text, imageUrls: images.slice(0, MAX_IMAGES) };
}

// 写真ではなさそうな画像（QR コード・アイコン・ロゴ・バナー・イラストなど）を、
// ファイルのパスや alt・class・id の言葉から見分ける。
const NON_PHOTO_WORDS_EXACT = new Set(["qr", "qrcode", "btn", "bnr", "ico", "img_qr"]);
const NON_PHOTO_WORDS_PREFIX = ["icon", "logo", "banner", "button", "sprite", "avatar", "badge", "emblem", "illust", "arrow", "qrcode"];
const NON_PHOTO_JA = /QR|ＱＲ|二次元コード|アイコン|ロゴ|バナー|ボタン|イラスト|マーク|シンボル|キャラクター/i;

function looksLikeNonPhoto(text: string): boolean {
  if (NON_PHOTO_JA.test(text)) return true;
  const words = text
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  return words.some((w) => NON_PHOTO_WORDS_EXACT.has(w) || NON_PHOTO_WORDS_PREFIX.some((p) => w.startsWith(p)));
}

// 本文ではない要素。ページ全体から先に除く。
const NOISE_TAGS = "head, script, style, noscript, nav, header, footer, aside, form, iframe, svg";

// クラス名や id にこの語が入っている要素は、関連記事・広告・共有ボタンなどとみなして除く。
// 短い語は単語として一致したときだけ、長い語は単語の先頭が一致したとき（relatedPosts など）に除く。
const NOISE_WORDS_EXACT = new Set(["ad", "ads", "pr", "sns"]);
const NOISE_WORDS_PREFIX = ["related", "recommend", "ranking", "popular", "advert", "sponsor", "share", "social", "sidebar", "breadcrumb"];

// 文字のほとんどがリンクのかたまり（関連記事や広告の一覧）を除くときの、リンクの文字の割合
const LINK_DENSITY_LIMIT = 0.6;

type Element = ReturnType<typeof parse>;

function textLength(el: Element) {
  return el.text.replace(/\s+/g, "").length;
}

// リンクではない文字の数
function plainTextLength(el: Element) {
  const linkLength = el.querySelectorAll("a").reduce((sum, a) => sum + textLength(a), 0);
  return Math.max(0, textLength(el) - linkLength);
}

// 本文の範囲を選ぶ。<article> が本文とは限らない（関連記事のカードが <article> のサイトもある）ので、
// リンクでない文字がいちばん多い <article> を選び、それが <main>（なければ <body>）の文字の 3 割に満たなければ、
// <main> か <body> をそのまま使う。閉じタグが崩れたページでは、パーサーが <main> や <body> を落とすことがあるので、最後は <html> を使う。
function pickMainContent(root: Element): Element {
  const outer = root.querySelector("main") ?? root.querySelector("body") ?? root.querySelector("html") ?? root;
  let best: Element | null = null;
  let bestLength = 0;
  for (const article of root.querySelectorAll("article")) {
    const length = plainTextLength(article);
    if (length > bestLength) {
      best = article;
      bestLength = length;
    }
  }
  if (best && bestLength >= plainTextLength(outer) * 0.3) return best;
  return outer;
}

function hasNoiseName(el: Element) {
  const names = `${el.getAttribute("class") ?? ""} ${el.getAttribute("id") ?? ""}`;
  const words = names
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2") // relatedPosts → related Posts
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  return words.some((w) => NOISE_WORDS_EXACT.has(w) || NOISE_WORDS_PREFIX.some((p) => w.startsWith(p)));
}

// 本文の範囲から、関連記事・広告・共有ボタン・リンクの一覧を除く。
function removeNoiseBlocks(body: Element) {
  const bodyPlainLength = plainTextLength(body);
  for (const el of body.querySelectorAll("div, section, article, ul, ol, table, dl, p, span")) {
    if (!el.parentNode) continue;
    const plain = plainTextLength(el);
    // 名前だけで決めると、本文を包む要素（class="has-sidebar" など）まで消すおそれがある。本文の半分以上を含むものは残す
    if (hasNoiseName(el) && plain < bodyPlainLength * 0.5) {
      el.remove();
      continue;
    }
    const total = textLength(el);
    if (el.tagName !== "P" && el.tagName !== "SPAN" && total > 0 && (total - plain) / total > LINK_DENSITY_LIMIT) {
      el.remove();
    }
  }
}
