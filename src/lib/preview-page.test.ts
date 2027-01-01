import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { chooseTags, extractPlaces, isAiConfigured } from "./ai";
import { fetchPage } from "./fetch-page";
import { previewPage } from "./preview-page";

vi.mock("./ai", () => ({ extractPlaces: vi.fn(), chooseTags: vi.fn(), isAiConfigured: vi.fn() }));
vi.mock("./fetch-page", () => ({ fetchPage: vi.fn() }));

const content = { pageTitle: "金閣寺", text: "金閣寺は京都にある寺院です。", imageUrls: [] };

// saved_pages の title 読み出しと tags 読み出しの両方に答える
function fakeSupabase(rows: { title: string; tags: string[] }[] = []) {
  const select = vi.fn().mockReturnValue({ order: vi.fn().mockResolvedValue({ data: rows, error: null }) });
  return { from: vi.fn().mockReturnValue({ select }) } as unknown as SupabaseClient;
}

beforeEach(() => {
  vi.mocked(isAiConfigured).mockReturnValue(true);
  vi.mocked(fetchPage).mockResolvedValue(content);
  vi.mocked(extractPlaces).mockResolvedValue({ main_place: "金閣寺", places: ["金閣寺", "京都"] });
  vi.mocked(chooseTags).mockResolvedValue({ seasons: ["秋"], tags: ["寺社"], new_tag: "" });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("previewPage", () => {
  it("保存せずに、AI の地名とタグを返す", async () => {
    const result = await previewPage(fakeSupabase(), "https://example.com/");
    expect(result).toMatchObject({ ok: true, title: "金閣寺", related_places: ["金閣寺", "京都"], tags: ["秋", "寺社"] });
    expect(result.ok && result.tagOptions).toEqual(expect.arrayContaining(["秋", "寺社"]));
  });

  it("AI が未設定ならエラー", async () => {
    vi.mocked(isAiConfigured).mockReturnValue(false);
    expect(await previewPage(fakeSupabase(), "https://example.com/")).toMatchObject({ ok: false });
    expect(fetchPage).not.toHaveBeenCalled();
  });

  it("ページを読めなければエラー", async () => {
    vi.mocked(fetchPage).mockRejectedValue(new Error("404"));
    const result = await previewPage(fakeSupabase(), "https://example.com/");
    expect(result).toMatchObject({ ok: false });
  });

  it("地名が見つからなければエラー", async () => {
    vi.mocked(extractPlaces).mockResolvedValue(null);
    expect(await previewPage(fakeSupabase(), "https://example.com/")).toMatchObject({ ok: false });
  });

  it("タグ付けに失敗しても、地名は返す", async () => {
    vi.mocked(chooseTags).mockRejectedValue(new Error("down"));
    expect(await previewPage(fakeSupabase(), "https://example.com/")).toMatchObject({ ok: true, title: "金閣寺", tags: [] });
  });
});
