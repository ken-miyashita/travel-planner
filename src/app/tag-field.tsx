// 編集画面のタグ欄。季節も楽しみ方も区別せず、今あるタグから好きな数だけ選べ、新しいタグも入力できる
export function TagField({ options, selected }: { options: string[]; selected: string[] }) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1 text-sm">タグ（季節や楽しみ方。いくつでも選べます）</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((tag) => (
          <label
            key={tag}
            className="cursor-pointer rounded-full border border-zinc-300 px-3 py-1 text-sm has-checked:border-emerald-700 has-checked:bg-emerald-100 has-checked:text-emerald-900 has-focus-visible:outline-2 dark:border-zinc-700 dark:has-checked:bg-emerald-900 dark:has-checked:text-emerald-100"
          >
            <input type="checkbox" name="tags" value={tag} defaultChecked={selected.includes(tag)} className="sr-only" />
            {tag}
          </label>
        ))}
      </div>
      <label className="flex flex-col gap-1">
        <span className="text-sm">新しいタグ（一覧にないときだけ。カンマか「、」で区切る）</span>
        <input name="new_tags" className="input" placeholder="鉄道, 離島" />
      </label>
    </fieldset>
  );
}
