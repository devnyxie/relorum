import { describe, expect, it } from "vitest";
import { arrange, cropToTile, gripOnTile, itemAt, moveTo, tidy } from "./arrange";

const grid = { columns: 2, width: 210, gapX: 10, gapY: 20 };
const heights = new Map([["a", 100], ["b", 50], ["c", 80], ["d", 60], ["e", 40]]);
const order = ["a", "b", "c", "d", "e"];

describe("arrange", () => {
  it("fills columns in turn", () => {
    const { slots, height } = arrange(order, heights, grid);
    expect(slots.get("b")).toEqual({ x: 110, y: 0, width: 100, height: 50 });
    expect(slots.get("c")).toEqual({ x: 0, y: 120, width: 100, height: 80 });
    expect(slots.get("d")!.y).toBe(70);
    expect(height).toBe(260);
  });

  it("is empty without items", () => {
    expect(arrange([], heights, grid).height).toBe(0);
  });

  it("finds the item under a point, also outside the edges", () => {
    const at = (x: number, y: number) => itemAt({ x, y }, order, arrange(order, heights, grid), grid);
    expect(at(50, 50)).toBe("a");
    expect(at(150, 90)).toBe("d");
    expect(at(-30, -30)).toBe("a");
    expect(at(400, 10)).toBe("b");
    expect(at(150, 900)).toBe("e");
    expect(itemAt({ x: 0, y: 0 }, [], arrange([], heights, grid), grid)).toBeNull();
  });

  it("moves an item to an index", () => {
    expect(moveTo(order, "a", 2)).toEqual(["b", "c", "a", "d", "e"]);
    expect(moveTo(order, "e", 0)).toEqual(["e", "a", "b", "c", "d"]);
  });

  it("lines rows up as tiles, in the same columns", () => {
    const tiles = tidy(grid);
    const { slots, height } = arrange(order, heights, tiles);
    expect(slots.get("c")).toEqual({ x: 0, y: 110, width: 100, height: 100 });
    expect(slots.get("d")).toEqual({ x: 110, y: 110, width: 100, height: 100 });
    expect(height).toBe(320);
    expect(itemAt({ x: 150, y: 115 }, order, { slots, height }, tiles)).toBe("d");
  });

  it("crops a picture to its middle square", () => {
    expect(cropToTile(100, 150)).toEqual({ scale: 1, x: 0, y: 25 });
    expect(cropToTile(100, 80)).toEqual({ scale: 1.25, x: 10, y: 0 });
  });

  it("keeps the held point on the tile", () => {
    const crop = cropToTile(100, 150);
    expect(gripOnTile({ x: 40, y: 75 }, crop, 100)).toEqual({ x: 40, y: 50 });
    expect(gripOnTile({ x: 40, y: 190 }, crop, 100)).toEqual({ x: 40, y: 85 });
  });
});
