import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { deleteSavedPage, updateSavedPage } from "@/app/actions";
import { SavedPageForm } from "@/app/saved-page-form";
import { placePath } from "@/lib/place-path";
import { requireUser } from "@/lib/auth";
import { getSavedPage } from "@/lib/saved-pages";
import { loadKnownTags } from "@/lib/tag-pages";

export default function EditPage({ params }: PageProps<"/pages/[id]/edit">) {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 px-6 py-12">
      <Suspense fallback={<p className="text-zinc-500">読み込み中…</p>}>
        <EditContent params={params} />
      </Suspense>
    </main>
  );
}

async function EditContent({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const page = await getSavedPage(id);
  if (!page) notFound();
  const { supabase } = await requireUser();
  const tagOptions = await loadKnownTags(supabase);

  return (
    <>
      <Link href={placePath(page.title)} className="text-sm underline">
        ← まとめに戻る
      </Link>
      <h1 className="text-2xl font-semibold">保存した場所を編集</h1>
      <SavedPageForm
        action={updateSavedPage.bind(null, page.id, page.tags)}
        submitLabel="更新"
        defaults={{ title: page.title, url: page.url, related_places: page.related_places, comment: page.comment, tags: page.tags }}
        tagOptions={tagOptions}
      />
      <form action={deleteSavedPage.bind(null, page.id)}>
        <button type="submit" className="button-secondary text-red-700 dark:text-red-400">
          削除
        </button>
      </form>
    </>
  );
}
