import { describe, expect, it } from "vitest";
import {
  DEFAULT_FILTERS,
  clearFilters,
  filtersToSearchParams,
  hasActiveFilters,
  parseFiltersFromSearchParams,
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
