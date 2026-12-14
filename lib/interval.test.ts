import { describe, expect, it } from "vitest";
import { timesPerMonth } from "./interval";

describe("timesPerMonth", () => {
  it("counts calendar cadences, not 30-day blocks", () => {
    expect(timesPerMonth(30) * 12).toBe(12);
    expect(timesPerMonth(365) * 12).toBeCloseTo(1);
    expect(timesPerMonth(7) * 12).toBeCloseTo(52);
  });

  it("measures other intervals in days", () => {
    expect(timesPerMonth(10)).toBeCloseTo(3.044);
  });
});
