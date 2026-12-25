"use client";

import { useActionState } from "react";
import { saveHome, type SetHomeState } from "./actions";

// 自宅の欄。旅行の出発地点に使う。住所までは要らないので、最寄り駅か市区町村で入れてもらう
// maxLength は、サーバー側の src/lib/home.ts の MAX_HOME_NAME を渡してもらう（このファイルからサーバーの部品を読まない）
export function HomeForm({ current, maxLength }: { current: string | null; maxLength: number }) {
  const [state, action, pending] = useActionState<SetHomeState, FormData>(saveHome, {});

  return (
    <form action={action} className="flex flex-col gap-2">
      <label className="flex flex-col gap-1">
        <span className="text-sm text-zinc-500">自宅（最寄り駅か市区町村。旅行の出発地点に使う）</span>
        <input
          name="home"
          defaultValue={current ?? ""}
          placeholder="例: 横浜駅、世田谷区"
          maxLength={maxLength}
          required
          className="input"
        />
      </label>
      {state.error && <p className="text-sm text-red-700 dark:text-red-400">{state.error}</p>}
      {state.saved && (
        <p className="text-sm text-green-700 dark:text-green-400">
          自宅を「{state.saved.name}」にしました。見つかった場所: {state.saved.foundAs}
        </p>
      )}
      <button type="submit" disabled={pending} className="button-secondary">
        {pending ? "保存中…" : current ? "自宅を変える" : "自宅を登録する"}
      </button>
    </form>
  );
}
