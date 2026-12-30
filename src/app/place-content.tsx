import Link from "next/link";
import type { MapPage } from "@/lib/map-page";
import { placePath } from "@/lib/place-path";

// 場所の説明（docs/ui-components.md）: 地名・保存したページの件数・タグ・概要ページへのリンク。
// 枠は持たない。どこに出すかは、配置の部品（map-desktop/・map-phone/）が決める。
export function PlaceInfo({ page, onClose }: { page: MapPage; onClose: () => void }) {
  return (
    <>
      <div className="flex items-start justify-between gap-2">
        <strong className="truncate text-base">{page.title}</strong>
        <ClosePlaceButton title={page.title} onClose={onClose} />
      </div>
      <div>
        <p>保存したページ: {page.count} 件</p>
        {page.tags.length > 0 && <p className="text-zinc-600">{page.tags.join("、")}</p>}
      </div>
      <Link href={placePath(page.title)} className="narrow:flex narrow:min-h-11 narrow:items-center text-blue-700 underline">
        まとめと写真を見る
      </Link>
    </>
  );
}

// その場所の選択を外す X
function ClosePlaceButton({ title, onClose }: { title: string; onClose: () => void }) {
  return (
    <button
      type="button"
      onClick={onClose}
      aria-label={`${title} を閉じる`}
      className="-mt-1 -mr-1 narrow:-mt-2 narrow:h-11 narrow:w-11 shrink-0 rounded px-2 py-0.5 text-lg leading-none text-zinc-500 hover:bg-zinc-100"
    >
      ×
    </button>
  );
}
