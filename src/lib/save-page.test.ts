import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { extractPlaces, isAiConfigured } from "./ai";
import { fetchPage } from "./fetch-page";
import { geocode } from "./geocode";
import { savePage } from "./save-page";

vi.mock("./ai", () => ({ extractPlaces: vi.fn(), isAiConfigured: vi.fn() }));
vi.mock("./fetch-page", () => ({ fetchPage: vi.fn() }));
vi.mock("./geocode", () => ({ geocode: vi.fn() }));

const content = { pageTitle: "金閣寺 - Wikipedia", text: "金閣寺は京都にある寺院です。", imageUrls: ["https://example.com/a.jpg"] };

function fakeSupabase(insertError: { message: string; code?: string } | null = null) {
  const insert = vi.fn().mockResolvedValue({ error: insertError });
  const from = vi.fn().mockReturnValue({ insert });
  return { client: { from } as unknown as SupabaseClient, from, insert };
}

beforeEach(() => {
  vi.mocked(fetchPage).mockResolvedValue(content);
  vi.mocked(isAiConfigured).mockReturnValue(true);
  vi.mocked(extractPlaces).mockResolvedValue({ main_place: "金閣寺", places: ["金閣寺", "京都"] });
  vi.mocked(geocode).mockResolvedValue({ lat: 35.03, lng: 135.72 });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("savePage", () => {
  it("地名と関連地名が入っていれば AI を呼ばず、そのまま保存する", async () => {
    const db = fakeSupabase();
    const result = await savePage(db.client, "user-1", { url: "https://example.com/", title: "清水寺", related_places: ["京都"] });

    expect(result).toEqual({ ok: true, title: "清水寺", related_places: ["京都"] });
    expect(extractPlaces).not.toHaveBeenCalled();
    expect(geocode).toHaveBeenCalledWith("清水寺");
    expect(db.from).toHaveBeenCalledWith("saved_pages");
    expect(db.insert).toHaveBeenCalledWith({
      url: "https://example.com/",
      title: "清水寺",
      related_places: ["京都"],
      lat: 35.03,
      lng: 135.72,
      page_title: content.pageTitle,
      page_text: content.text,
      image_urls: content.imageUrls,
      user_id: "user-1",
    });
  });

  it("コメントがあれば、コメントも保存する", async () => {
    const db = fakeSupabase();
    await savePage(db.client, "user-1", { url: "https://example.com/", title: "清水寺", related_places: ["京都"], comment: "秋に行く" });
    expect(db.insert).toHaveBeenCalledWith(expect.objectContaining({ comment: "秋に行く" }));
  });

  it("地名と関連地名が空なら、AI が見つけた地名と関連地名を使う", async () => {
    const db = fakeSupabase();
    const result = await savePage(db.client, "user-1", { url: "https://example.com/", title: "", related_places: [] });

    expect(result).toEqual({ ok: true, title: "金閣寺", related_places: ["金閣寺", "京都"] });
    expect(extractPlaces).toHaveBeenCalledWith({ url: "https://example.com/", ...content });
    expect(geocode).toHaveBeenCalledWith("金閣寺");
  });

  it("地名が空なら、保存済みの地名を重複なしで AI に渡す", async () => {
    const db = fakeSupabase();
    const order = vi.fn().mockResolvedValue({ data: [{ title: "金沢市" }, { title: "清水寺" }, { title: "金沢市" }], error: null });
    db.from.mockReturnValue({ insert: db.insert, select: vi.fn().mockReturnValue({ order }) });
    const result = await savePage(db.client, "user-1", { url: "https://example.com/", title: "", related_places: [] });

    expect(result.ok).toBe(true);
    expect(extractPlaces).toHaveBeenCalledWith({ url: "https://example.com/", ...content, knownPlaces: ["金沢市", "清水寺"] });
  });

  it("AI が「市」を付けて答えても、保存済みの表記にそろえて保存する", async () => {
    vi.mocked(extractPlaces).mockResolvedValue({ main_place: "金沢市", places: ["金沢市", "兼六園"] });
    const db = fakeSupabase();
    const order = vi.fn().mockResolvedValue({ data: [{ title: "金沢" }], error: null });
    db.from.mockReturnValue({ insert: db.insert, select: vi.fn().mockReturnValue({ order }) });
    const result = await savePage(db.client, "user-1", { url: "https://example.com/", title: "", related_places: [] });

    expect(result).toEqual({ ok: true, title: "金沢", related_places: ["金沢市", "兼六園"] });
    expect(geocode).toHaveBeenCalledWith("金沢");
  });

  it("保存済みの地名を読めなくても、AI の地名で保存する", async () => {
    const db = fakeSupabase();
    const order = vi.fn().mockResolvedValue({ data: null, error: { message: "timeout" } });
    db.from.mockReturnValue({ insert: db.insert, select: vi.fn().mockReturnValue({ order }) });
    const result = await savePage(db.client, "user-1", { url: "https://example.com/", title: "", related_places: [] });

    expect(result).toEqual({ ok: true, title: "金閣寺", related_places: ["金閣寺", "京都"] });
  });

  it("地名が入っていれば、保存済みの地名は読まない", async () => {
    const db = fakeSupabase();
    const select = vi.fn();
    db.from.mockReturnValue({ insert: db.insert, select });
    await savePage(db.client, "user-1", { url: "https://example.com/", title: "京都", related_places: [] });

    expect(extractPlaces).toHaveBeenCalledOnce();
    expect(select).not.toHaveBeenCalled();
  });

  it("関連地名だけ入っていれば、地名だけを AI の結果で埋め、関連地名はそのまま", async () => {
    const db = fakeSupabase();
    const result = await savePage(db.client, "user-1", { url: "https://example.com/", title: "", related_places: ["紅葉"] });

    expect(result).toEqual({ ok: true, title: "金閣寺", related_places: ["紅葉"] });
  });

  it("地名だけ入っていれば、関連地名だけを AI の結果で埋め、地名はそのまま", async () => {
    const db = fakeSupabase();
    const result = await savePage(db.client, "user-1", { url: "https://example.com/", title: "京都", related_places: [] });

    expect(result).toEqual({ ok: true, title: "京都", related_places: ["金閣寺", "京都"] });
  });

  it("AI が失敗しても、地名が入っていれば保存する", async () => {
    vi.mocked(extractPlaces).mockRejectedValue(new Error("rate limited"));
    const db = fakeSupabase();
    const result = await savePage(db.client, "user-1", { url: "https://example.com/", title: "京都", related_places: [] });

    expect(result).toEqual({ ok: true, title: "京都", related_places: [] });
    expect(db.insert).toHaveBeenCalledOnce();
  });

  it("AI が失敗して地名も空なら、保存せず理由を返す", async () => {
    vi.mocked(extractPlaces).mockRejectedValue(new Error("rate limited"));
    const db = fakeSupabase();
    const result = await savePage(db.client, "user-1", { url: "https://example.com/", title: "", related_places: [] });

    expect(result).toEqual({ ok: false, error: "ページから地名を見つけられませんでした。地名（タイトル）を入れてください" });
    expect(db.insert).not.toHaveBeenCalled();
  });

  it("AI が地名を見つけられず地名も空なら、保存せず理由を返す", async () => {
    vi.mocked(extractPlaces).mockResolvedValue(null);
    const db = fakeSupabase();
    const result = await savePage(db.client, "user-1", { url: "https://example.com/", title: "", related_places: [] });

    expect(result.ok).toBe(false);
    expect(db.insert).not.toHaveBeenCalled();
  });

  it("ページを読めず地名も空なら、読めなかった理由を返す", async () => {
    vi.mocked(fetchPage).mockRejectedValue(new Error("ページを取得できませんでした（HTTP 404）"));
    const db = fakeSupabase();
    const result = await savePage(db.client, "user-1", { url: "https://example.com/", title: "", related_places: [] });

    expect(result).toEqual({
      ok: false,
      error: "ページを読めませんでした（ページを取得できませんでした（HTTP 404））。地名（タイトル）を入れてください",
    });
    expect(extractPlaces).not.toHaveBeenCalled();
  });

  it("ページを読めなくても、地名が入っていれば本文なしで保存する", async () => {
    vi.mocked(fetchPage).mockRejectedValue(new Error("HTML のページではありません"));
    const db = fakeSupabase();
    const result = await savePage(db.client, "user-1", { url: "https://example.com/a.pdf", title: "京都", related_places: [] });

    expect(result).toEqual({ ok: true, title: "京都", related_places: [] });
    const row = db.insert.mock.calls[0][0];
    expect(row).not.toHaveProperty("page_text");
    expect(row).not.toHaveProperty("image_urls");
  });

  it("AI が未設定で地名も空なら、未設定だと伝える", async () => {
    vi.mocked(isAiConfigured).mockReturnValue(false);
    const db = fakeSupabase();
    const result = await savePage(db.client, "user-1", { url: "https://example.com/", title: "", related_places: [] });

    expect(result).toEqual({ ok: false, error: "AI が未設定です（ANTHROPIC_API_KEY）。地名（タイトル）を入れてください" });
    expect(extractPlaces).not.toHaveBeenCalled();
  });

  it("地名から位置が見つからなければ、緯度経度を null で保存する", async () => {
    vi.mocked(geocode).mockResolvedValue(null);
    const db = fakeSupabase();
    await savePage(db.client, "user-1", { url: "https://example.com/", title: "どこか", related_places: ["x"] });

    expect(db.insert.mock.calls[0][0]).toMatchObject({ lat: null, lng: null });
  });

  it("データベースへの書き込みに失敗したら、エラーを返す", async () => {
    const db = fakeSupabase({ message: "new row violates row-level security policy" });
    const result = await savePage(db.client, "user-1", { url: "https://example.com/", title: "京都", related_places: ["x"] });

    expect(result).toEqual({ ok: false, error: "保存できませんでした: new row violates row-level security policy" });
  });

  it("同じ URL がすでに保存されていれば、取り込み済みだと伝える", async () => {
    const db = fakeSupabase({ message: "duplicate key value violates unique constraint", code: "23505" });
    const result = await savePage(db.client, "user-1", { url: "https://example.com/", title: "京都", related_places: ["x"] });

    expect(result).toEqual({ ok: false, error: "すでに取り込んであります", duplicate: true });
  });

  it("タグを渡したときは、そのタグと付け終わった印も保存する", async () => {
    const db = fakeSupabase();
    await savePage(db.client, "user-1", { url: "https://example.com/", title: "清水寺", related_places: ["京都"], tags: ["秋", "寺社"] });
    expect(db.insert).toHaveBeenCalledWith(expect.objectContaining({ tags: ["秋", "寺社"], tagged_at: expect.any(String) }));
  });
});
