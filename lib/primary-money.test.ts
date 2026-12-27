import { describe, expect, it } from "vitest";
import { TODAY, primaryMonthly, monthlySpendByType, tagSummaries, toISO, type HistoryEvent, type Item, type Tag } from "./domain";

function item(over: Partial<Item>): Item {
  return {
    id: "i",
    name: "Item",
    type: "subscription",
    tags: [],
    questions: [],
    avgIntervalDays: 30,
    intervalSet: false,
    stockCount: 0,
    lastLogged: "2026-01-01",
    predictedNext: null,
    lifecycle: "active",
    endings: [],
    history: [],
    rules: [],
    showInPlanning: true,
    planningVisibility: "auto",
    predictionConfidence: "measured",
    lastViewedAt: null,
    pinnedAt: null,
    currency: "EUR",
    primaryRate: 1,
    ...over,
  };
}

const lastMonth = toISO(new Date(TODAY.getFullYear(), TODAY.getMonth() - 1, 10));

function charge(over: Partial<HistoryEvent>): HistoryEvent {
  return { id: "e", date: lastMonth, kind: "renewal", deletable: true, fromBank: true, currency: "EUR", ...over };
}

describe("display money", () => {
  it("converts an item in another currency into the display one", () => {
    expect(primaryMonthly(item({ price: 43, currency: "PLN", primaryRate: 0.23 }))).toBeCloseTo(9.89);
  });

  it("leaves out an item no rate covers instead of adding it unconverted", () => {
    expect(primaryMonthly(item({ price: 100, currency: "XAU", primaryRate: null }))).toBe(0);
  });

  it("totals tags across currencies in the primary one, marked converted", () => {
    const tag: Tag = { id: "t", name: "Home", color: "blue" };
    const other: Tag = { id: "o", name: "Fun", color: "red" };
    const totals = tagSummaries(
      [
        item({ price: 10, tags: [tag, other] }),
        item({ price: 43, currency: "PLN", primaryRate: 0.23, tags: [tag] }),
      ],
      "EUR",
    );
    expect(totals.get("t")?.monthly).toBeCloseTo(19.89);
    expect(totals.get(null)?.monthly).toBeCloseTo(19.89);
    expect(totals.get("t")?.converted).toBe(true);
    expect(totals.get("o")?.converted).toBe(false);
  });

  it("buckets logged spend at each charge's own day's rate", () => {
    const months = monthlySpendByType(
      [
        item({ history: [charge({ price: 10, primaryPrice: 10 })] }),
        item({ currency: "PLN", history: [charge({ price: 43, currency: "PLN", primaryPrice: 10.1 })] }),
        // No rate that day: left out rather than counted as 50 €.
        item({ currency: "XAU", primaryRate: null, history: [charge({ price: 50, currency: "XAU" })] }),
      ],
      1,
    );
    expect(months[0].total).toBeCloseTo(20.1);
  });
});
