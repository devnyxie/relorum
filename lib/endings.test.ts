import { describe, expect, it } from "vitest";
import { TODAY, addDays, dueChip, monthlyEquivalent, shortDate, toISO, type Ending, type Item } from "./domain";
import { endedWord, lastPaymentAfter, paymentsBetween, paymentsLeft } from "./endings";

const day = (offset: number) => toISO(addDays(TODAY, offset));

function ending(over: Partial<Ending>): Ending {
  return { id: "e", endsOn: day(60), paidOff: false, open: true, ...over };
}

function item(over: Partial<Item>): Item {
  return {
    id: "i",
    name: "Loan",
    type: "obligation",
    tags: [],
    questions: [],
    avgIntervalDays: 30,
    intervalSet: false,
    stockCount: 0,
    lastLogged: day(-20),
    predictedNext: day(10),
    lifecycle: "active",
    endings: [],
    price: 300,
    history: [],
    rules: [],
    showInPlanning: true,
    planningVisibility: "auto",
    predictionConfidence: "measured",
    lastViewedAt: null,
    pinnedAt: null,
    currency: "PLN",
    primaryRate: 1,
    ...over,
  };
}

describe("payments left", () => {
  it("counts the next and the last", () => {
    expect(paymentsBetween("2027-01-10", "2027-03-10", 30)).toBe(3);
  });

  it("counts a last payment that drifts a few days past the date given, as the server does", () => {
    // Every 30 days from Jan 10: the third lands Mar 11, after Mar 10.
    expect(paymentsBetween("2027-01-10", "2027-03-09", 30)).toBe(3);
    // A week past is the next cycle's, not this one's.
    expect(paymentsBetween("2027-01-10", "2027-03-01", 30)).toBe(2);
  });

  it("has none when the last payment is before the next", () => {
    expect(paymentsBetween("2027-01-10", "2026-12-01", 30)).toBeNull();
  });

  it("is only a bill's, and only while it's still being paid", () => {
    expect(paymentsLeft(item({ endings: [ending({ paidOff: true })] }))).toBe(2);
    expect(paymentsLeft(item({ type: "subscription", endings: [ending({})] }))).toBeNull();
    expect(paymentsLeft(item({ lifecycle: "ended", endings: [ending({ paidOff: true })] }))).toBeNull();
  });
});

describe("last payment from a count", () => {
  it("keeps a monthly bill on its day of the month", () => {
    expect(toISO(lastPaymentAfter("2027-01-10", 30, 24))).toBe("2028-12-10");
  });

  it("steps a weekly one by its days", () => {
    expect(toISO(lastPaymentAfter("2027-01-10", 7, 3))).toBe("2027-01-24");
  });
});

describe("an item that ends", () => {
  it("costs as usual until it has nothing more due", () => {
    expect(monthlyEquivalent(item({ endings: [ending({ paidOff: true })] }))).toBeCloseTo(300);
    expect(monthlyEquivalent(item({ lifecycle: "ending", predictedNext: null, endings: [ending({})] }))).toBe(0);
    expect(monthlyEquivalent(item({ lifecycle: "ended", predictedNext: null, endings: [ending({ endsOn: day(-5) })] }))).toBe(0);
  });

  it("says so on its chip", () => {
    const ended = ending({ endsOn: day(-5) });
    expect(dueChip(item({ lifecycle: "ending", predictedNext: null, endings: [ending({})] })).label).toBe(`Ends ${shortDate(day(60))}`);
    expect(dueChip(item({ lifecycle: "ended", predictedNext: null, endings: [{ ...ended, paidOff: true }] })).label).toBe(`Paid off ${shortDate(day(-5))}`);
    expect(dueChip(item({ lifecycle: "ended", predictedNext: null, endings: [ended] })).label).toBe(`Ended ${shortDate(day(-5))}`);
    expect(dueChip(item({ lifecycle: "paused", predictedNext: day(40), endings: [ending({ endsOn: day(-5), resumesOn: day(40) })] })).label).toBe(
      `Back ${shortDate(day(40))}`,
    );
  });

  it("is named in its own kind's words", () => {
    expect(endedWord("obligation", { paidOff: true })).toBe("Paid off");
    expect(endedWord("subscription", { paidOff: false })).toBe("Cancelled");
    expect(endedWord("consumable", { paidOff: false })).toBe("Stopped buying");
    expect(endedWord("durable", { paidOff: false })).toBe("Not replacing");
  });
});
