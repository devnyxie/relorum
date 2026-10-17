// Compact axis ticks ("11k" instead of "10942.23") - Intl's "compact"
// notation handles the rounding/suffix, we just strip the currency bits.
export function compactAmount(value: number): string {
  return new Intl.NumberFormat(undefined, {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(value);
}

export function formatShare(share: number): string {
  if (share > 0 && share < 0.01) return "<1%";
  return new Intl.NumberFormat(undefined, { style: "percent", maximumFractionDigits: 0 }).format(share);
}
