import { describe, expect, it } from "vitest";
import type { Wish } from "./wishes-api";
import { moveWish, openThenDecided, placeIn } from "./wish-order";

const wish = (id: string, position: number, decidedOn?: string) =>
  ({ id, position, outcome: decidedOn && { kind: "bought", decidedOn } }) as Wish;
const ids = (wishes: Wish[]) => wishes.map((w) => w.id).join("");
const list = [wish("c", 5), wish("a", -1), wish("b", 2), wish("d", 9)];

describe("wish order", () => {
  it("lists open wishes as ranked, then decided ones, newest first", () => {
    const all = [wish("x", 1, "2026-10-01"), wish("b", 3), wish("y", 0, "2026-12-01"), wish("a", 2)];
    expect(ids(all.sort(openThenDecided))).toBe("abyx");
  });

  it("names the neighbour a drag ended beside", () => {
    expect(placeIn(["a", "b", "c"], ["c", "a", "b"], "c")).toEqual({ before: "a" });
    expect(placeIn(["a", "b", "c"], ["b", "c", "a"], "a")).toEqual({ after: "c" });
    expect(placeIn(["a", "b"], ["a", "b"], "a")).toBeNull();
  });

  it("moves and renumbers", () => {
    expect(ids(moveWish(list, "d", { before: "a" }))).toBe("dabc");
    expect(ids(moveWish(list, "a", { after: "c" }))).toBe("bcad");
    expect(moveWish(list, "a", { after: "c" }).map((w) => w.position)).toEqual([1, 2, 3, 4]);
    expect(moveWish(list, "a", { before: "gone" })).toBe(list);
  });
});
