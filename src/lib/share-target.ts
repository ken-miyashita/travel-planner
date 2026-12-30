// Android の「共有」からの保存（docs/plan-develop-smartphone.md の段階 3）。
// 共有すると、ブラウザが登録画面を ?title=…&text=…&url=… 付きで開く（src/app/manifest.ts の share_target）。

export const SHARE_PATH = "/register";

type Param = string | string[] | undefined;
export type ShareParams = { url?: Param; text?: Param; title?: Param };

// 文の中の URL。空白か、日本語のかっこや句読点で終わりとみなす
const URL_IN_TEXT = /https?:\/\/[^\s<>"「」『』（）【】、。]+/gi;

function lastUrlIn(text: string): string | null {
  // 引用した文のあとにページの URL が付くことが多いので、最後のものを使う
  const found = text.match(URL_IN_TEXT)?.at(-1);
  if (!found) return null;
  let url = found.replace(/[.,!?;:'！？]+$/, "");
  // 「(https://…)」の閉じかっこは外す。URL の中に開きかっこがあれば、URL の一部とみなす
  if (url.endsWith(")") && !url.includes("(")) url = url.slice(0, -1);
  return URL.canParse(url) ? url : null;
}

// 共有された URL。Android では url ではなく text（たまに title）に入ってくるので、順に探す。
// 共有で開いたのでなければ null、共有されたのに URL がなければ "not_found"
export function readShare(params: ShareParams): { url: string } | "not_found" | null {
  const values = [params.url, params.text, params.title].map((v) => (Array.isArray(v) ? v[0] : v)?.trim() ?? "");
  if (values.every((v) => v === "")) return null;
  for (const value of values) {
    const url = lastUrlIn(value);
    if (url) return { url };
  }
  return "not_found";
}

// ログインしたあとに戻る場所。よそのサイトへ送られないよう、登録画面だけを許し、ほかは地図に戻す
export function pathAfterLogin(next: unknown): string {
  return typeof next === "string" && (next === SHARE_PATH || next.startsWith(`${SHARE_PATH}?`)) ? next : "/";
}
