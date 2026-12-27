import { describe, expect, it } from "vitest";
import { ideasBeside } from "./wish-ideas";

const names = (wished: string[]) => ideasBeside(wished.map((name) => ({ name })), 4).map((i) => i.name);

describe("ideasBeside", () => {
  it("fills the places wishes don't", () => {
    expect(names([])).toHaveLength(4);
    expect(names(["Bike"])).toEqual(["A trip", "A new phone", "For the home"]);
    expect(names(["a", "b", "c", "d"])).toEqual([]);
    expect(names(["a", "b", "c", "d", "e"])).toEqual([]);
  });

  it("skips ideas already wished for and still fills every place", () => {
    expect(names(["A trip"])).toEqual(["A new phone", "For the home", "A gift"]);
  });
});
