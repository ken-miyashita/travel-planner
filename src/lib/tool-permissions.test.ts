import { describe, expect, it } from "vitest";
import { createChatTools } from "./chat-tools";
import { CHAT_ALLOWED_PERMISSIONS, TOOL_PERMISSIONS, checkToolPermissions, type ToolPermission } from "./tool-permissions";

const table: Record<string, ToolPermission[]> = {
  search_pages: ["read_pages"],
  save_plan: ["read_trips", "write_plans"],
};

describe("checkToolPermissions", () => {
  it("どのツールも表にあり、権限が許した中に収まれば ok", () => {
    expect(checkToolPermissions([{ name: "search_pages" }], new Set(["read_pages"]), table)).toEqual({ ok: true });
    expect(
      checkToolPermissions([{ name: "search_pages" }, { name: "save_plan" }], new Set(["read_pages", "read_trips", "write_plans"]), table),
    ).toEqual({ ok: true });
  });

  it("ツールがなければ ok", () => {
    expect(checkToolPermissions([], new Set(), table)).toEqual({ ok: true });
  });

  it("表にないツールがあれば、だめ", () => {
    const result = checkToolPermissions([{ name: "search_pages" }, { name: "delete_everything" }], new Set(["read_pages"]), table);
    expect(result).toEqual({ ok: false, error: "ツール delete_everything の権限が表にありません" });
  });

  it("許していない権限を 1 つでも持つツールがあれば、だめ", () => {
    const result = checkToolPermissions([{ name: "save_plan" }], new Set(["read_pages", "read_trips"]), table);
    expect(result).toEqual({ ok: false, error: "ツール save_plan の権限（write_plans）は許していません" });
  });

  it("Object の組み込みの名前（toString など）は、表にあるとみなさない", () => {
    expect(checkToolPermissions([{ name: "toString" }], new Set(["read_pages"]), table).ok).toBe(false);
    expect(checkToolPermissions([{ name: "__proto__" }], new Set(["read_pages"]), table).ok).toBe(false);
  });

  it("名前のないものは、だめ", () => {
    expect(checkToolPermissions([{} as { name: string }], new Set(["read_pages"]), table).ok).toBe(false);
  });
});

describe("TOOL_PERMISSIONS", () => {
  it("保存したページを調べるツールは、どれも保存したページを読むだけ", () => {
    for (const tool of createChatTools({} as never)) {
      expect(TOOL_PERMISSIONS[tool.name]).toEqual(["read_pages"]);
    }
  });

  it("チャットで今あるツールを使える", () => {
    expect(checkToolPermissions(createChatTools({} as never), CHAT_ALLOWED_PERMISSIONS)).toEqual({ ok: true });
  });
});
