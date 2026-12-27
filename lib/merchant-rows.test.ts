import { expect, it } from "vitest";
import { merchantRows } from "./merchant-rows";

const merchants = (count: number) => Array.from({ length: count }, (_, i) => ({ name: `Shop ${i + 1}`, amount: (100 - i).toFixed(2), payments: i + 1 }));
const rowsOf = (category: string, list: { name: string; amount: string; payments: number }[]) =>
  Object.values(merchantRows([{ month: "2026-11", by_category: [{ category, merchants: list }] }])["2026-11"])[0];

it("shows up to six merchants as they are", () => {
  expect(rowsOf("Dining", merchants(6)).map((r) => r.label)).toEqual(["Shop 1", "Shop 2", "Shop 3", "Shop 4", "Shop 5", "Shop 6"]);
});

it("folds what's past the first five, losing no money", () => {
  const rows = rowsOf("Dining", merchants(8));
  expect(rows).toHaveLength(6);
  expect(rows[5]).toEqual({ merchant: null, label: "3 others", amount: 95 + 94 + 93, payments: 6 + 7 + 8, folded: true });
});

it("names cash nobody logged", () => {
  expect(rowsOf("Cash", [{ name: "", amount: "70.00", payments: 0 }])[0]).toMatchObject({ merchant: null, label: "Not logged", folded: false });
});
