import { type Item, primaryMonthly, formatPrice, formatWholePrice } from "@/lib/domain";

// The cost of saying yes, against the same monthly total Home shows. When
// the item takes only some of a shop's charges, the shop's real spend sits
// beside it, so one receipt is never mistaken for the whole shop. A pick
// from an account in another currency adds to the total at today's rate.
export function MonthlyImpact({
  monthly,
  currency,
  primaryRate,
  items,
  primaryCurrency,
  shop,
}: {
  monthly: number | null;
  currency: string;
  primaryRate: number | null;
  items: Item[];
  primaryCurrency: string;
  shop?: { name: string; monthlySpend: number } | null;
}) {
  if (monthly == null || monthly <= 0) return null;
  const total = items.reduce((sum, i) => sum + primaryMonthly(i), 0);
  const converted = currency !== primaryCurrency && primaryRate != null ? monthly * primaryRate : null;
  return (
    <p className="text-footnote text-muted-foreground">
      <span className="font-medium text-foreground tabular-nums">+{formatPrice(monthly, currency)}</span>
      {converted != null && <span className="tabular-nums"> (≈ {formatPrice(converted, primaryCurrency)})</span>} a month
      {shop && shop.monthlySpend > 0 ? (
        <>
          {" "}
          on its own. All of {shop.name} comes to about{" "}
          <span className="text-foreground tabular-nums">{formatWholePrice(shop.monthlySpend, currency)}</span> a month.
        </>
      ) : (
        "."
      )}{" "}
      {primaryRate != null && (
        <>
          Your recurring total becomes{" "}
          <span className="font-medium text-foreground tabular-nums">{formatPrice(total + monthly * primaryRate, primaryCurrency)}</span>.
        </>
      )}
    </p>
  );
}
