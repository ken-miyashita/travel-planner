import { addSavedPage } from "../actions";
import { SavedPageForm } from "../saved-page-form";

// 登録画面: 行きたい場所のページを保存する。保存してもやめても地図に戻る。
export default function RegisterPage() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 px-6 py-12">
      <h1 className="text-2xl font-semibold">行きたい場所を保存</h1>
      <SavedPageForm action={addSavedPage} submitLabel="保存" titleOptional cancelHref="/" />
    </main>
  );
}
