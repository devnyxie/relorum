import { AnimatedNumber } from "./animated-number";
import { ApproxPrimary } from "./approx-primary";
import { StatCard } from "./stat-card";

// Total spent so far this month plus how it compares with the same number
// of days into last month (server/expenses/summary.go's spend_change_percent).
export function SpentThisMonthCard({
  amount,
  changePercent,
  currency,
  primaryRate,
}: {
  amount: number;
  changePercent: number | null;
  currency: string;
  primaryRate: number | null;
}) {
  return (
    <StatCard label="Spent this month">
        <span className="mt-1 text-display font-semibold tracking-tight tabular-nums text-foreground">
          <AnimatedNumber value={amount} currency={currency} />
        </span>
        <ApproxPrimary amount={amount} currency={currency} rate={primaryRate} className="text-caption" />
        <Comparison changePercent={changePercent} />
    </StatCard>
  );
}

function Comparison({ changePercent }: { changePercent: number | null }) {
  if (changePercent === null) return null;
  const pct = Math.round(Math.abs(changePercent));
  if (pct < 1) {
    return <span className="text-caption text-muted-foreground">About the same as this time last month</span>;
  }
  const less = changePercent < 0;
  return (
    <span className={`text-caption ${less ? "text-type-consumable" : "text-destructive"}`}>
      {pct}% {less ? "less" : "more"} than this time last month
    </span>
  );
}
