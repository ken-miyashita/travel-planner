import { redirect } from "next/navigation";
import { Suspense } from "react";

// パスワード変更は設定画面のダイアログに移した。変更後の戻り先（?changed=1）を設定画面へ回す。
export default function ChangePasswordPage({ searchParams }: PageProps<"/settings/password">) {
  return (
    <Suspense>
      <Redirect searchParams={searchParams} />
    </Suspense>
  );
}

async function Redirect({ searchParams }: Pick<PageProps<"/settings/password">, "searchParams">) {
  const { changed } = await searchParams;
  redirect(changed === "1" ? "/settings?changed=1" : "/settings");
  return null;
}
