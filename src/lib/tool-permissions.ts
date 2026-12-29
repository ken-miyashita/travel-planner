// AI に渡すツールの権限。
//
// AI がいつのまにか意図しないことをできるようにならないよう、ツールごとに「何を読み書きするか」を
// この表に書き、/api/chat は AI に渡す前に、どのツールも表に載っていて、許した権限の中に収まるかを確かめる。
// 表に載っていないツールや、許していない権限を持つツールがあれば、AI を呼ばない。
//
// - 今ある権限の範囲でツールを足すときは、TOOL_PERMISSIONS に 1 行足す
// - 新しい種類の権限を足す・チャットで許す権限を広げるときは、CHAT_ALLOWED_PERMISSIONS と、
//   それを確かめるテスト（src/app/api/chat/route.test.ts）も変える。差分に出るので、人が気づける

export type ToolPermission =
  | "read_pages" // 保存したページと場所の要約を読む
  | "read_trips" // 旅行・プラン・自宅を読む
  | "write_trips" // 旅行を作る・直す
  | "write_plans" // プランを作る・直す
  | "delete_trips_plans" // 旅行・プランを消す（ほかの書き込みより危ないので分ける）
  | "write_home" // 設定の自宅を書く
  | "search_places" // 外の場所検索（Google の Places API）に問い合わせる。使うたびに費用の数に入る
  | "show_on_screen"; // 画面（会話欄・プランカード・地図）に出すだけ。データには触れない

// ツールごとの権限
export const TOOL_PERMISSIONS: Readonly<Record<string, readonly ToolPermission[]>> = {
  // 保存したページを調べる（src/lib/chat-tools.ts）
  search_pages: ["read_pages"],
  count_pages: ["read_pages"],
  get_place: ["read_pages"],
  find_places_by_tags: ["read_pages"], // src/lib/tag-tools.ts

  // 旅行プランを作る（src/lib/planning-tools.ts）
  start_planning: ["read_trips", "show_on_screen"],
  stop_planning: ["show_on_screen"], // 閉じるだけ。保存した旅行には触れない
  set_home: ["write_home"],
  list_trips: ["read_trips", "show_on_screen"],
  show_trip: ["read_trips", "show_on_screen"],
  create_trip: ["read_trips", "write_trips", "show_on_screen"], // 出発地点を決めないときは自宅を読む
  update_trip: ["read_trips", "write_trips", "show_on_screen"],
  delete_trip: ["delete_trips_plans", "show_on_screen"],
  propose_transport_options: ["show_on_screen"],
  save_plan: ["read_trips", "read_pages", "write_plans", "show_on_screen"], // 地名の緯度経度を保存したページから探す
  set_plan_status: ["read_trips", "write_plans", "show_on_screen"],
  delete_plan: ["delete_trips_plans", "show_on_screen"],
  show_plan: ["read_trips", "show_on_screen"],
  compare_plans: ["read_trips", "show_on_screen"],
  find_lodging: ["read_trips", "search_places", "show_on_screen"],
  choose_lodging: ["read_trips", "search_places", "write_plans", "show_on_screen"],
};

// AI パネルのチャット（/api/chat）で許す権限
export const CHAT_ALLOWED_PERMISSIONS: ReadonlySet<ToolPermission> = new Set<ToolPermission>([
  "read_pages",
  "read_trips",
  "write_trips",
  "write_plans",
  "delete_trips_plans",
  "write_home",
  "search_places",
  "show_on_screen",
]);

export type ToolCheck = { ok: true } | { ok: false; error: string };

// ツールが、どれも表に載っていて、許した権限の中に収まるかを確かめる
export function checkToolPermissions(
  tools: readonly { name: string }[],
  allowed: ReadonlySet<ToolPermission>,
  table: Readonly<Record<string, readonly ToolPermission[]>> = TOOL_PERMISSIONS,
): ToolCheck {
  for (const tool of tools) {
    const name = typeof tool?.name === "string" ? tool.name : "（名前がない）";
    if (!Object.hasOwn(table, name)) return { ok: false, error: `ツール ${name} の権限が表にありません` };
    const denied = table[name].filter((p) => !allowed.has(p));
    if (denied.length > 0) return { ok: false, error: `ツール ${name} の権限（${denied.join("・")}）は許していません` };
  }
  return { ok: true };
}
