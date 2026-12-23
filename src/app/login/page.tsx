import Link from "next/link";
import { LoginForm } from "./login-form";

export default function LoginPage() {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col gap-6 px-6 py-16">
      <h1 className="text-2xl font-semibold">旅行プランナー</h1>
      <LoginForm />
      <Link href="/forgot-password" className="text-sm underline">
        パスワードを忘れた場合
      </Link>
    </main>
  );
}
