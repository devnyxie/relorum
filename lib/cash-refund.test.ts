import { describe, expect, it } from "vitest";
import { cashAfterRefund } from "./cash-refund";

describe("cashAfterRefund", () => {
  it("adds cash received since the last stated balance, that day included", () => {
    expect(cashAfterRefund(1340, 689, "2026-12-28", "2026-12-21").after).toBe(2029);
    expect(cashAfterRefund(1340, 689, "2026-12-21", "2026-12-21").after).toBe(2029);
    expect(cashAfterRefund(0, 50, "2026-12-21", null).after).toBe(50);
  });
  it("leaves a balance stated later alone", () => {
    expect(cashAfterRefund(1340, 689, "2026-12-15", "2026-12-21")).toEqual({ counted: true, before: 1340, after: 1340 });
  });
});
