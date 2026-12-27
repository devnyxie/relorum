import { describe, expect, it } from "vitest";
import type { BankPayee, BankPayment } from "./items-api";
import { type BankPick, canWiden, followerOf, followerOfCharges, pickFacts } from "./bank-picks";
import { draftFromPick, newItemDraft, repick, rescope, toCreateDraft, withInterval, withKind } from "./item-kinds";

const payment = (over: Partial<BankPayment> = {}): BankPayment => ({
  seriesId: "s1",
  name: "Telegram Premium",
  amount: 45.99,
  avgIntervalDays: null,
  chargeCount: 1,
  lastSeen: "2026-12-19",
  suggestedType: "subscription",
  checksEach: false,
  charges: [{ date: "2026-12-19", amount: 45.99 }],
  ...over,
});

const payee = (over: Partial<BankPayee> = {}): BankPayee => ({
  key: "p",
  name: "SGL",
  kind: "rare",
  seriesId: "s1",
  account: { id: "a1", name: "Main", bank: "Bank" },
  currency: "PLN",
  primaryRate: 1,
  chargeCount: 1,
  monthlySpend: 0,
  lastSeen: "2026-12-19",
  suggestedType: "subscription",
  bills: [],
  amounts: [],
  followed: [],
  payments: [],
  charges: [{ date: "2026-12-19", amount: 45.99 }],
  ...over,
});

const pick = (p = payment(), from = payee()): BankPick => ({ kind: "payment", payee: from, payment: p });

describe("the next date of an item from the bank", () => {
  const facts = pickFacts(pick());

  it("is counted from the last charge and follows the interval", () => {
    const monthly = draftFromPick(facts);
    expect(monthly.date).toBe("2027-01-18");
    expect(withInterval(monthly, 365, facts).date).toBe("2027-12-19");
  });

  it("stays the user's own on a manual item", () => {
    const draft = { ...newItemDraft("subscription"), date: "2027-02-03" };
    expect(withInterval(draft, 365, null).date).toBe("2027-02-03");
  });
});

describe("a chosen interval", () => {
  const facts = pickFacts(pick());

  it("is sent as chosen; a default or measured one isn't", () => {
    expect(toCreateDraft(draftFromPick(facts), facts, "PLN")).not.toHaveProperty("intervalSet");
    expect(toCreateDraft(withInterval(draftFromPick(facts), 365, facts), facts, "PLN")).toMatchObject({ intervalDays: 365, intervalSet: true });
  });

  it("is not sent for a manual item", () => {
    expect(toCreateDraft(withInterval(newItemDraft("subscription", "Gym", "48"), 365, null), null, "PLN")).not.toHaveProperty("intervalSet");
  });

  it("survives taking the whole payee instead", () => {
    const whole = pickFacts({ kind: "shop", payee: payee() });
    const next = rescope(withInterval(draftFromPick(facts), 365, facts), whole);
    expect(next).toMatchObject({ intervalDays: 365, intervalSet: true, date: "2027-12-19" });
  });
});

describe("the name", () => {
  const first = pickFacts(pick());
  const second = pickFacts(pick(payment({ seriesId: "s2", name: "Dune Awakening" })));

  it("follows a new pick when the last one filled it in", () => {
    expect(repick(repick(newItemDraft("subscription"), first), second).name).toBe("Dune Awakening");
  });

  it("stays when it was typed, also after changing kind", () => {
    const typed = { ...repick(newItemDraft("subscription"), first), name: "TG", named: true };
    expect(repick(typed, second).name).toBe("TG");
    expect(repick(withKind(typed, "obligation"), second).name).toBe("TG");
  });
});

describe("taking the whole payee", () => {
  it("is offered when the price varies or there are other charges", () => {
    expect(canWiden(pick())).toBe(false);
    expect(canWiden(pick(payment({ checksEach: true })))).toBe(true);
    expect(canWiden(pick(payment(), payee({ chargeCount: 3 })))).toBe(true);
    expect(canWiden(pick(payment(), payee({ chargeCount: 3, followed: [{ item: { id: "i", name: "Other" }, amountMin: 19, amountMax: 21 }] })))).toBe(false);
    expect(canWiden({ kind: "shop", payee: payee({ chargeCount: 3 }) })).toBe(false);
  });

  it("follows a known shop by itself, anyone else by the bank's name", () => {
    expect(pickFacts({ kind: "shop", payee: payee({ merchantId: "m1" }) }).source).toEqual({ merchantId: "m1", accountId: "a1" });
    expect(pickFacts({ kind: "shop", payee: payee() }).source).toEqual({ seriesId: "s1", whole: true });
  });
});

describe("amounts another item follows", () => {
  const other = { id: "i", name: "Play" };
  const taken = payee({ followed: [{ item: other, amountMin: 19, amountMax: 21 }] });

  it("finds overlap, touching ends included, as the server does", () => {
    expect(followerOf(taken, 21, 30)).toEqual(other);
    expect(followerOf(taken, 21.01, 30)).toBeNull();
    expect(followerOf(payee({ followed: [{ item: other, amountMin: null, amountMax: null }] }), 500, 500)).toEqual(other);
  });

  it("counts the slack that picked charges are followed with", () => {
    expect(followerOfCharges(taken, [21.5])).toEqual(other);
    expect(followerOfCharges(taken, [22.2])).toBeNull();
  });
});
