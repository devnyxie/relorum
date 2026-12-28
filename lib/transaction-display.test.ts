import { describe, expect, it } from "vitest";
import { fullyRefunded } from "./transaction-display";

describe("fullyRefunded", () => {
  it.each([
    ["1147.00", "1147.00", true],
    ["689.00", "688.99", true],
    ["72.48", "62.48", false],
    ["10.00", "9.90", false],
    ["10.00", null, false],
  ])("%s with %s paid back: %s", (amount, refunded_amount, expected) => {
    expect(fullyRefunded({ amount, refunded_amount })).toBe(expected);
  });
});
