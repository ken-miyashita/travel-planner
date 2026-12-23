import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

// パスワード再設定メールのリンクの行き先。セッションを作り、新しいパスワードを決める画面に送る。
// 受け取る形は 2 つ。
// - code: Supabase の標準のメール（{{ .ConfirmationURL }}）から、Supabase を通って戻ってくる形（PKCE）。
//   メールを頼んだときにブラウザの cookie に入れた鍵と合わせるので、同じブラウザで開く必要がある。
//   カスタム SMTP がないとメールのテンプレートを変えられないので、今はこちらを使う
// - token_hash: テンプレートを {{ .RedirectTo }}?token_hash={{ .TokenHash }}&type=recovery に変えたときの形。
//   別のブラウザで開いてもよい
export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  const tokenHash = request.nextUrl.searchParams.get("token_hash");
  const type = request.nextUrl.searchParams.get("type");

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(new URL("/reset-password", request.url));
  } else if (tokenHash && type === "recovery") {
    // token_hash の形では、再設定のリンクだけを受け付ける
    const supabase = await createClient();
    const { error } = await supabase.auth.verifyOtp({ type: "recovery", token_hash: tokenHash });
    if (!error) return NextResponse.redirect(new URL("/reset-password", request.url));
  }

  return NextResponse.redirect(new URL("/forgot-password?error=link", request.url));
}
