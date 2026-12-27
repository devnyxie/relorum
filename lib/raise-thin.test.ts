import { expect, it } from "vitest";
import { raiseThin } from "./raise-thin";

const sum = (list: number[]) => list.reduce((a, b) => a + b, 0);

it("lifts thin bands, keeps the month's height and the order", () => {
  const raised = raiseThin([105, 33, 4.2, 3.1, 0, 0.1], 4);
  expect(sum(raised)).toBeCloseTo(145.4);
  expect(raised.slice(3)).toEqual([4, 0, 4]);
  expect(Math.min(...raised.filter((h) => h > 0))).toBe(4);
  expect(raised[0]).toBeGreaterThan(raised[1]);
});

it("shares a month too low for all, and leaves an empty one alone", () => {
  expect(raiseThin([3, 1], 4)).toEqual([2, 2]);
  expect(raiseThin([0, 0], 4)).toEqual([0, 0]);
});
