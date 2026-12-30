import { beforeEach, describe, expect, it, vi } from "vitest";

const { getTrip, updatePlan } = vi.hoisted(() => ({ getTrip: vi.fn(), updatePlan: vi.fn() }));
vi.mock("@/lib/trips", () => ({ getTrip, updatePlan }));

import { setPlanStatusAction } from "./plan-actions";

const planId = "22222222-2222-4222-8222-222222222222";

describe("setPlanStatusAction", () => {
  beforeEach(() => vi.resetAllMocks());

  it("状態を変え、ほかのプランの変化も分かるよう、旅行を読み直して返す", async () => {
    const loaded = { trip: { id: "t1" }, plans: [{ id: planId, status: "decided" }, { id: "p2", status: "draft" }] };
    updatePlan.mockResolvedValue({ ok: true, value: { tripId: "t1" } });
    getTrip.mockResolvedValue(loaded);
    expect(await setPlanStatusAction(planId, "decided")).toEqual(loaded);
    expect(updatePlan).toHaveBeenCalledWith(planId, { status: "decided" });
    expect(getTrip).toHaveBeenCalledWith("t1");
  });

  it("変えられなかったら、エラーを返す", async () => {
    updatePlan.mockResolvedValue({ ok: false, error: "そのプランは見つかりませんでした" });
    expect(await setPlanStatusAction(planId, "decided")).toEqual({ error: "そのプランは見つかりませんでした" });
    expect(getTrip).not.toHaveBeenCalled();
  });

  it("id の形が正しくなければ、何も変えない", async () => {
    expect(await setPlanStatusAction("x", "decided")).toHaveProperty("error");
    expect(updatePlan).not.toHaveBeenCalled();
  });
});
