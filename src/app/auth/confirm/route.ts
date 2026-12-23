import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

// パスワード再設定メールのリンクの行き先。
// メールのテンプレートは {{ .RedirectTo }}?token_hash={{ .TokenHash }}&type=recovery にする。
// token_hash を確かめてセッションを作り、新しいパスワードを決める画面に送る。
export async function GET(request: NextRequest) {
  const tokenHash = request.nextUrl.searchParams.get("token_hash");
  const type = request.nextUrl.searchParams.get("type");

  // 再設定のリンクだけを受け付ける
  if (tokenHash && type === "recovery") {
    const supabase = await createClient();
    const { error } = await supabase.auth.verifyOtp({ type: "recovery", token_hash: tokenHash });
    if (!error) return NextResponse.redirect(new URL("/reset-password", request.url));
  }

  return NextResponse.redirect(new URL("/forgot-password?error=link", request.url));
}
