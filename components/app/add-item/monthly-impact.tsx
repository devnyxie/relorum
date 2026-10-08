import { type Item, formatPrice, formatWholePrice, monthlyEquivalent } from "@/lib/domain";

// The cost of saying yes, against the same monthly total Home shows. When
// the item takes only some of a shop's charges, the shop's real spend sits
// beside it, so one receipt is never mistaken for the whole shop.
export function MonthlyImpact({
  monthly,
  items,
  currency,
  shop,
}: {
  monthly: number | null;
  items: Item[];
  currency: string;
  shop?: { name: string; monthlySpend: number } | null;
}) {
  if (monthly == null || monthly <= 0) return null;
  const total = items.reduce((sum, i) => sum + monthlyEquivalent(i), 0);
  return (
    <p className="text-footnote text-muted-foreground">
      <span className="font-medium text-foreground tabular-nums">+{formatPrice(monthly, currency)}</span> a month
      {shop && shop.monthlySpend > 0 ? (
        <>
          {" "}
          on its own. All of {shop.name} comes to about{" "}
          <span className="text-foreground tabular-nums">{formatWholePrice(shop.monthlySpend, currency)}</span> a month.
        </>
      ) : (
        "."
      )}{" "}
      Your recurring total becomes <span className="font-medium text-foreground tabular-nums">{formatPrice(total + monthly, currency)}</span>.
    </p>
  );
}
