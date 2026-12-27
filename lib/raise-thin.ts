// Lifts a month's thin bands to `least` and takes that from the thicker ones by size, so the
// month keeps its height. A category with nothing spent stays at zero.
export function raiseThin(heights: number[], least: number): number[] {
  const total = heights.reduce((sum, h) => sum + h, 0);
  const spent = heights.filter((h) => h > 0).length;
  if (least === 0 || spent === 0) return heights;
  // A month too low for all of them shares what it has.
  const floor = Math.min(least, total / spent);
  let raised = new Set<number>();
  for (;;) {
    const rest = heights.reduce((sum, h, i) => (raised.has(i) ? sum : sum + h), 0);
    const scale = rest > 0 ? (total - floor * raised.size) / rest : 0;
    const thin = heights.flatMap((h, i) => (h > 0 && !raised.has(i) && h * scale < floor ? [i] : []));
    if (thin.length === 0) return heights.map((h, i) => (raised.has(i) ? floor : h * scale));
    raised = new Set([...raised, ...thin]);
  }
}
