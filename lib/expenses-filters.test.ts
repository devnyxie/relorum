import { describe, expect, it } from "vitest";
import {
  DEFAULT_FILTERS,
  clearFilters,
  filtersToSearchParams,
  hasActiveFilters,
  parseFiltersFromSearchParams,
  spendingFilters,
} from "./expenses-filters";

describe("the bank tab in the filter state", () => {
  it("round-trips through the URL", () => {
    const f = { ...DEFAULT_FILTERS, bank: "b1", q: "rent" };
    expect(parseFiltersFromSearchParams(filtersToSearchParams(f))).toEqual(f);
    expect(parseFiltersFromSearchParams(new URLSearchParams()).bank).toBeNull();
  });

  it("is a view, not a filter", () => {
    const f = { ...DEFAULT_FILTERS, bank: "b1" };
    expect(hasActiveFilters(f)).toBe(false);
    expect(clearFilters({ ...f, q: "rent" }).bank).toBe("b1");
  });
});

describe("spendingFilters", () => {
  const before = { ...DEFAULT_FILTERS, sort: "amount" as const, bank: "bank-1", amountMin: "50", q: "old" };

  it("narrows to one merchant's spending in one month, keeping the sort and the tab", () => {
    expect(spendingFilters(before, "2028-02", "Dining", "Cafe")).toEqual({
      ...DEFAULT_FILTERS, sort: "amount", bank: "bank-1", categories: ["Dining"], q: "Cafe", dateFrom: "2028-02-01", dateTo: "2028-02-29", direction: "debit",
    });
  });

  it("covers the whole category without a merchant", () => {
    expect(spendingFilters(before, "2026-12", "Dining", null)).toMatchObject({ q: "", dateFrom: "2026-12-01", dateTo: "2026-12-31" });
  });
});
