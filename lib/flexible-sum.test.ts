import { describe, expect, it } from "vitest";
import type { FlexibleSummary } from "./bank-api";
import { flexibleSum } from "./flexible-sum";

function summary(over: Partial<FlexibleSummary> = {}): FlexibleSummary {
  return {
    balance: "5000.00",
    low_date: "2026-01-20",
    everyday_by_low: "1000.00",
    margin_by_low: "300.10",
    projected_low: "1699.90",
    cushion: "500.00",
    set_aside: "0.00",
    ready_now: "1199.90",
    bills_due: [{ id: "rent", name: "Rent", amount: "2000.00", due: "2026-01-05", tracked: true }],
    income_due: [],
    ...over,
  } as FlexibleSummary;
}

const taken = (f: FlexibleSummary) => flexibleSum(f).parts.reduce((sum, p) => sum + p.amount, 0);

describe("flexibleSum", () => {
  it("goes from the balance to what's ready, without empty parts", () => {
    const sum = flexibleSum(summary());
    expect(sum.parts.map((p) => p.key)).toEqual(["bills", "everyday", "margin", "cushion"]);
    expect(sum.have - taken(summary())).toBeCloseTo(sum.ready, 2);
    expect(sum.short).toBe(0);
  });

  it("counts only the bills and income that fall by the lowest day", () => {
    const f = summary({
      bills_due: [
        { id: "a", name: "A", amount: "100.00", due: "2026-01-20", tracked: true },
        { id: "b", name: "B", amount: "900.00", due: "2026-01-21", tracked: true },
      ],
      income_due: [
        { name: "Side job", amount: "400.00", due: "2026-01-10" },
        { name: "Side job", amount: "400.00", due: "2026-01-25" },
      ],
    });
    const sum = flexibleSum(f);
    expect(sum.have).toBe(5400);
    expect(sum.parts[0]).toMatchObject({ key: "bills", amount: 100 });
  });

  it("fills the parts in order when running short", () => {
    const sum = flexibleSum(summary({ balance: "2500.00", ready_now: "0.00" }));
    expect(sum.parts.map((p) => p.covered)).toEqual([2000, 500, 0, 0]);
    expect(sum.short).toBeCloseTo(1300.1, 2);
  });

  it("covers nothing from an overdrawn balance", () => {
    const sum = flexibleSum(summary({ balance: "-100.00", ready_now: "0.00" }));
    expect(sum.parts.every((p) => p.covered === 0)).toBe(true);
    expect(sum.short).toBeCloseTo(3900.1, 2);
  });
});
