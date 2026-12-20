import { describe, expect, it } from "vitest";
import type { BankPayee } from "./items-api";
import { bestMatches, linkedHere, looseCharges, searchPayees } from "./payee-match";

function payee(name: string, over: Partial<BankPayee> = {}): BankPayee {
  return {
    key: name,
    name,
    kind: "shop",
    account: null,
    currency: "PLN",
    primaryRate: 1,
    chargeCount: 3,
    monthlySpend: 0,
    lastSeen: "2026-12-01",
    suggestedType: "consumable",
    bills: [],
    amounts: [],
    charges: [],
    ...over,
  };
}

const bill = (amount: number, days: number, item: { id: string; name: string } | null = null) => ({
  seriesId: `s${amount}`,
  name: "bill",
  amount,
  avgIntervalDays: days,
  chargeCount: 4,
  lastSeen: "2026-12-01",
  suggestedType: "obligation" as const,
  item,
  chargesOn: null,
  charges: [],
});

const item = { id: "i1", name: "Phone instalments", price: 89, currency: "PLN", avgIntervalDays: 30, history: [] };

describe("bestMatches", () => {
  it("ranks a payee with the same price and rhythm above groceries", () => {
    const shop = payee("Biedronka", { amounts: [{ amount: 12.05, item: null, charges: [] }] });
    const phone = payee("Media Expert raty", { kind: "bills", bills: [bill(89, 31)] });
    expect(bestMatches(item, [shop, phone]).map((p) => p.name)).toEqual(["Media Expert raty"]);
  });

  it("ignores a shop basket that happened to cost the same", () => {
    const shop = payee("Biedronka", {
      amounts: [{ amount: 89, item: null, charges: [{ transactionId: "a", date: "2026-11-01", amount: 89 }, { transactionId: "b", date: "2026-12-01", amount: 89 }] }],
    });
    expect(bestMatches(item, [shop])).toEqual([]);
  });

  it("matches on a shared word", () => {
    expect(bestMatches(item, [payee("Phone House")]).map((p) => p.name)).toEqual(["Phone House"]);
  });

  it("leaves out what's already wholly linked here", () => {
    const linked = payee("Media Expert raty", { kind: "bills", bills: [bill(89, 31, { id: "i1", name: "Phone instalments" })] });
    expect(linkedHere(linked, "i1")).toBe(true);
    expect(bestMatches(item, [linked])).toEqual([]);
  });
});

describe("searchPayees", () => {
  const play = payee("Play", { amounts: [{ amount: 30, item: null, charges: [] }] });
  const zabka = payee("Żabka", { amounts: [{ amount: 3.5, item: null, charges: [] }] });

  it("finds by name without accents", () => {
    expect(searchPayees([play, zabka], "zab").map((p) => p.name)).toEqual(["Żabka"]);
  });

  it("finds by amount", () => {
    expect(searchPayees([play, zabka], "30").map((p) => p.name)).toEqual(["Play"]);
    expect(searchPayees([play, zabka], "3,5").map((p) => p.name)).toEqual(["Żabka"]);
  });
});

describe("looseCharges", () => {
  it("lists every charge newest first with who holds it", () => {
    const p = payee("Play", {
      amounts: [
        { amount: 30, item: { id: "i2", name: "Top-up" }, charges: [{ transactionId: "a", date: "2026-10-01", amount: 30 }] },
        { amount: 49.99, item: null, charges: [{ transactionId: "b", date: "2026-11-01", amount: 49.99 }] },
      ],
    });
    expect(looseCharges(p).map((c) => [c.transactionId, c.item?.name ?? null])).toEqual([
      ["b", null],
      ["a", "Top-up"],
    ]);
  });
});
