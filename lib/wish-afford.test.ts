import { describe, expect, it } from "vitest";
import type { Money } from "./bank-api";
import { stageOf, wishCost, type Wish } from "./wishes-api";
import { affordability, coolingOff, priceChange } from "./wish-afford";

function wish(over: Partial<Wish> = {}): Wish {
  return {
    id: "w",
    name: "Thing",
    position: 1,
    createdAt: "2026-12-01",
    currency: "PLN",
    prices: [{ amount: "1000.00", recordedOn: "2026-12-01" }],
    primaryRate: 1,
    progress: "0.00",
    holdings: [],
    contributions: [],
    ...over,
  };
}

function money(readyNow: string, monthlyExtra: string | null): Money {
  return {
    flexible: { ready_now: readyNow, monthly_change: monthlyExtra },
    currency: "PLN",
  } as Money;
}

describe("affordability", () => {
  it("needs a price and a Flexible number", () => {
    expect(affordability(wish({ prices: [] }), money("5000", "100"))).toEqual({ kind: "unpriced" });
    expect(affordability(wish(), null)).toEqual({ kind: "unknown" });
    expect(affordability(wish({ primaryRate: null }), money("5000", "100"))).toEqual({ kind: "unknown" });
  });

  it("fits what's ready now, in the primary currency", () => {
    expect(affordability(wish({ primaryRate: 4.27 }), money("5000", null))).toEqual({
      kind: "fits",
      missing: 4270,
      spare: 730,
    });
  });

  it("counts what's already set aside for it", () => {
    expect(affordability(wish({ progress: "700.00" }), money("300", "100"))).toMatchObject({ kind: "fits", missing: 300 });
    expect(affordability(wish({ progress: "1200.00" }), money("0", null))).toMatchObject({ kind: "fits", missing: 0 });
  });

  it("estimates months from the usual monthly extra", () => {
    expect(affordability(wish(), money("250", "300"))).toEqual({ kind: "months", missing: 1000, months: 3 });
    expect(affordability(wish(), money("250", "0"))).toEqual({ kind: "stretch", missing: 1000, short: 750 });
    expect(affordability(wish(), money("250", null))).toEqual({ kind: "stretch", missing: 1000, short: 750 });
  });
});

describe("wish helpers", () => {
  it("stage follows money set aside and the outcome", () => {
    expect(stageOf(wish())).toBe("wanted");
    expect(stageOf(wish({ progress: "10.00" }))).toBe("saving");
    expect(stageOf(wish({ schedule: { accountId: "a", mode: "fixed", amount: "50", dayOfMonth: 1, active: true } }))).toBe("saving");
    expect(stageOf(wish({ progress: "10.00", outcome: { kind: "bought", decidedOn: "2026-12-10" } }))).toBe("done");
  });

  it("cooling off until the day passes", () => {
    expect(coolingOff(wish({ decideAfter: "2026-12-20" }), "2026-12-19")).toBe(true);
    expect(coolingOff(wish({ decideAfter: "2026-12-19" }), "2026-12-19")).toBe(false);
    expect(coolingOff(wish(), "2026-12-19")).toBe(false);
  });

  it("price change since first noted", () => {
    const prices = [
      { amount: "1000.00", recordedOn: "2026-11-01" },
      { amount: "900.00", recordedOn: "2026-12-01" },
    ];
    expect(priceChange(wish({ prices }))).toBeCloseTo(-0.1);
    expect(priceChange(wish())).toBeNull();
  });

  it("a linked payment is what it cost, not the noted price", () => {
    const purchase = { id: "t", name: "Shop", amount: "900.00", currency: "PLN", date: "2026-12-10", primaryRate: 1 };
    const bought = (over: Partial<typeof purchase> = {}) =>
      wish({ outcome: { kind: "bought", decidedOn: "2026-12-10", purchase: { ...purchase, ...over } } });
    expect(wishCost(wish())).toEqual({ amount: 1000, currency: "PLN", primaryRate: 1 });
    expect(wishCost(wish({ prices: [] }))).toBeNull();
    expect(wishCost(bought())).toEqual({ amount: 900, currency: "PLN", primaryRate: 1 });
    expect(wishCost(bought({ currency: "EUR", primaryRate: 4.2 }))).toEqual({ amount: 900, currency: "EUR", primaryRate: 4.2 });
  });
});
