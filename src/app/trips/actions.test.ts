import { beforeEach, describe, expect, it, vi } from "vitest";

const { deleteTrip, revalidatePath } = vi.hoisted(() => ({ deleteTrip: vi.fn(), revalidatePath: vi.fn() }));
vi.mock("@/lib/trips", () => ({ deleteTrip }));
vi.mock("next/cache", () => ({ revalidatePath }));

import { deleteTripAction } from "./actions";

describe("deleteTripAction", () => {
  beforeEach(() => vi.clearAllMocks());

  it("旅行を消せたら、一覧と地図画面を読み直す", async () => {
    deleteTrip.mockResolvedValue({ ok: true, value: null });
    expect(await deleteTripAction("t1")).toEqual({});
    expect(deleteTrip).toHaveBeenCalledWith("t1");
    expect(revalidatePath).toHaveBeenCalledWith("/trips");
    expect(revalidatePath).toHaveBeenCalledWith("/");
  });

  it("消せなかったら、エラーを返す", async () => {
    deleteTrip.mockResolvedValue({ ok: false, error: "その旅行は見つかりませんでした" });
    expect(await deleteTripAction("t1")).toEqual({ error: "その旅行は見つかりませんでした" });
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});
