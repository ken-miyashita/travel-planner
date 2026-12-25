import { beforeEach, describe, expect, it, vi } from "vitest";
import { requireUser } from "./auth";
import { fakeSupabase } from "./fake-supabase.test-helper";
import { findSpot } from "./find-spot";
import { getHome, setHome } from "./home";

vi.mock("./auth", () => ({ requireUser: vi.fn() }));
vi.mock("./find-spot", () => ({ findSpot: vi.fn() }));

function useDb(responses: Parameters<typeof fakeSupabase>[0]) {
  const db = fakeSupabase(responses);
  vi.mocked(requireUser).mockResolvedValue({ supabase: db.client, user: { id: "user-1" } } as never);
  return db;
}

beforeEach(() => {
  vi.mocked(findSpot).mockResolvedValue({ lat: 35.4658, lng: 139.6223, label: "日本、神奈川県横浜市西区 横浜駅" });
});

describe("getHome", () => {
  it("設定がなければ null", async () => {
    useDb([{ data: null, error: null }]);
    expect(await getHome()).toBeNull();
  });

  it("自宅がまだ空なら null", async () => {
    useDb([{ data: { home_name: null, home_lat: null, home_lng: null }, error: null }]);
    expect(await getHome()).toBeNull();
  });

  it("自宅の名前と緯度経度を返す", async () => {
    useDb([{ data: { home_name: "横浜駅", home_lat: 35.4, home_lng: 139.6 }, error: null }]);
    expect(await getHome()).toEqual({ name: "横浜駅", lat: 35.4, lng: 139.6 });
  });

  it("読めなければ投げる", async () => {
    useDb([{ data: null, error: { message: "boom" } }]);
    await expect(getHome()).rejects.toThrow("自宅を読めませんでした");
  });
});

describe("setHome", () => {
  it("空なら、データベースも場所の検索も使わない", async () => {
    const db = useDb([]);
    expect(await setHome("  ")).toEqual({ ok: false, error: expect.stringContaining("入れてください") });
    expect(db.calls).toHaveLength(0);
    expect(findSpot).not.toHaveBeenCalled();
  });

  it("長すぎれば断る", async () => {
    const db = useDb([]);
    expect((await setHome("あ".repeat(101))).ok).toBe(false);
    expect(db.calls).toHaveLength(0);
  });

  it("場所が見つからなければ保存しない", async () => {
    vi.mocked(findSpot).mockResolvedValue(null);
    const db = useDb([]);
    const result = await setHome("どこでもない町");
    expect(result).toEqual({ ok: false, error: expect.stringContaining("見つかりませんでした") });
    expect(db.calls).toHaveLength(0);
  });

  it("名前から緯度経度を求めて、本人の設定に保存する", async () => {
    const db = useDb([{ data: null, error: null }]);
    const result = await setHome(" 横浜駅 ");
    expect(result).toEqual({
      ok: true,
      home: { name: "横浜駅", lat: 35.4658, lng: 139.6223 },
      foundAs: "日本、神奈川県横浜市西区 横浜駅",
    });
    expect(findSpot).toHaveBeenCalledWith("横浜駅");
    expect(db.calls[0].table).toBe("user_settings");
    expect(db.argOf(db.calls[0], "upsert")?.[0]).toEqual(
      expect.objectContaining({ user_id: "user-1", home_name: "横浜駅", home_lat: 35.4658, home_lng: 139.6223 }),
    );
  });

  it("保存に失敗したら知らせる", async () => {
    useDb([{ data: null, error: { message: "boom" } }]);
    expect((await setHome("横浜駅")).ok).toBe(false);
  });
});
