import { formatPrice } from "@/lib/domain";

// Where the balance is already committed, drawn like iOS Settings' storage
// bar: filled segments are goals and expected spend (computeExpensesSummary's
// expected_remaining_spend - the same word the "safe to spend" tooltip
// already uses for this, not a third phrasing), the unfilled track is
// what's free (= safe to spend - the same arithmetic, not a second model
// of it). When commitments exceed the balance the bar fills completely
// and the caption states the shortfall instead of a negative "free".
export function BalanceAllocation({
  balance,
  goals,
  upcoming,
  currency,
}: {
  balance: number;
  goals: number;
  upcoming: number;
  currency: string;
}) {
  const committed = goals + upcoming;
  const denominator = Math.max(balance, committed);
  if (denominator <= 0) return null;

  const free = balance - committed;
  const pct = (n: number) => `${(Math.max(0, n) / denominator) * 100}%`;

  return (
    <div className="mt-1 flex flex-col gap-1.5">
      <div
        className="flex h-1.5 w-full overflow-hidden rounded-full bg-foreground/10"
        role="img"
        aria-label={`${formatPrice(goals, currency)} for goals, ${formatPrice(upcoming, currency)} expected spend, ${
          free >= 0 ? `${formatPrice(free, currency)} free` : `short by ${formatPrice(-free, currency)}`
        }`}
      >
        {goals > 0 && (
          <div
            className="h-full"
            style={{ width: pct(goals), backgroundColor: "var(--goals)" }}
          />
        )}
        {upcoming > 0 && (
          <div
            className="h-full"
            style={{ width: pct(upcoming), backgroundColor: "var(--expected-spend)" }}
          />
        )}
      </div>
      <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] tabular-nums text-muted-foreground">
        {goals > 0 && (
          <LegendItem
            color="var(--goals)"
            label="Goals"
            value={formatPrice(goals, currency)}
          />
        )}
        {upcoming > 0 && (
          <LegendItem
            color="var(--expected-spend)"
            label="Expected spend"
            value={formatPrice(upcoming, currency)}
          />
        )}
        {/* No "Free" legend item - that figure is exactly the Safe to
            spend tile this bar sits inside, so labeling it a second time
            here just repeats the headline number. The bar's own unfilled
            track already reads as "the rest", the same way iOS Settings'
            storage bar leaves free space unlabeled. Only the shortfall
            gets a line, since that's a warning this tile doesn't say
            anywhere else. */}
        {free < 0 && (
          <span className="font-medium text-destructive">Short by {formatPrice(-free, currency)}</span>
        )}
      </div>
    </div>
  );
}

// This codebase always sets custom theme colors via var(--token) inline
// (see lib/expense-categories.ts), never a bg-{token} Tailwind class, so
// the dot follows that same convention instead of the two diverging.
function LegendItem({ color, label, value }: { color: string; label: string; value: string }) {
  return (
    <span className="flex items-center gap-1">
      <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: color }} />
      {label} <span className="text-foreground">{value}</span>
    </span>
  );
}
