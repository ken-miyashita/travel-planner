import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { SHARE_PATH } from "@/lib/share-target";
import { getSupabaseEnv } from "@/lib/supabase/env";

// ログインしていなくても開ける画面（ログインと、パスワードを忘れたときの再設定）
const PUBLIC_PATHS = new Set(["/login", "/forgot-password", "/auth/confirm"]);

// リクエストのたびに Supabase のログイン状態（cookie）を更新し、
// ログインしていなければ /login に送る（/api を除く）。本当の権限チェックはページとサーバー関数、データベース側で行う。
export async function proxy(request: NextRequest) {
  // /api は Chrome 拡張がトークン付きで呼ぶ。ログインの確認は各 Route Handler で行う
  if (request.nextUrl.pathname.startsWith("/api/")) return NextResponse.next();

  const env = getSupabaseEnv();
  if (!env) return NextResponse.next();

  let response = NextResponse.next({ request });

  const supabase = createServerClient(env.url, env.publishableKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options),
        );
      },
    },
  });

  const { data } = await supabase.auth.getClaims();
  const loggedIn = Boolean(data?.claims);

  if (!loggedIn && !PUBLIC_PATHS.has(request.nextUrl.pathname)) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    // 「共有」から開いた登録画面は、ログインしたあとに戻れるよう、共有された中身ごと渡す
    const { pathname, search } = request.nextUrl;
    if (pathname === SHARE_PATH && search) url.searchParams.set("next", pathname + search);
    return NextResponse.redirect(url);
  }

  return response;
}

export const config = {
  // manifest.webmanifest は、ブラウザがログインの cookie なしで読む（src/app/manifest.ts）
  matcher: ["/((?!_next/static|_next/image|favicon.ico|manifest.webmanifest|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
};
