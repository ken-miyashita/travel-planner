// プラン作りで、サーバー（AI のツール）から AI パネルへ送る出来事（プラン作りの段階 3）。
// /api/chat の NDJSON に、文字の断片（text）などと混ぜて流す（chat-protocol.ts の ChatEvent）。
// 画面はこれを受けて、旅行とプラン（PlansProvider）、プランカード、地図の経路、会話欄の部品を変える。

import type { LodgingOption, Plan, TransportOption, Trip } from "./plan";

// 会話欄に、AI の返答と一緒に出す部品（docs/ui-components.md）
export type ChatWidget =
  | { kind: "transport_options"; options: TransportOption[] } // 交通案カード
  | { kind: "comparison"; planIds: string[] } // 比較表
  | { kind: "trip_list"; tripIds: string[] } // 旅行一覧
  // 宿の候補カード。どのプランの何日目（1 から）の、どの地域の候補か
  | { kind: "lodging_options"; planId: string; day: number; area: string; options: LodgingOption[] };

export type PlanEvent =
  | { type: "start_draft" } // 旅行を開いていなければ、下書きを開く
  | { type: "open_trip"; tripId: string } // 旅行を開く（プランがまだなくてもよい）
  | { type: "close_trip" } // 開いている旅行を閉じる（保存したものは消えない）
  | { type: "trips"; trips: Trip[]; plans: Plan[] } // 旅行とプランを、新しい中身に入れ替える（なければ足す。届かなかったものは消さない）
  | { type: "trip_removed"; tripId: string }
  | { type: "plan_removed"; planId: string }
  | { type: "show_plan"; planId: string } // プランカードと地図に出す（そのプランの旅行を開く）
  | { type: "widget"; widget: ChatWidget };

const PLAN_EVENT_TYPES = new Set<string>(["start_draft", "open_trip", "close_trip", "trips", "trip_removed", "plan_removed", "show_plan", "widget"]);

export function isPlanEvent(event: { type: string }): event is PlanEvent {
  return PLAN_EVENT_TYPES.has(event.type);
}

// プラン作りのツールの名前（planning-tools.ts）。AI パネルで「プランを作っています」と出し分けるのに使う
export const PLANNING_TOOL_NAMES: ReadonlySet<string> = new Set([
  "start_planning",
  "stop_planning",
  "set_home",
  "list_trips",
  "show_trip",
  "create_trip",
  "update_trip",
  "delete_trip",
  "propose_transport_options",
  "save_plan",
  "set_plan_status",
  "delete_plan",
  "show_plan",
  "compare_plans",
  "find_lodging",
  "choose_lodging",
]);
