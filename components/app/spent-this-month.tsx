import { AnimatedNumber } from "./animated-number";
import { cn } from "@/lib/utils";
import { GLASS } from "./glass";
import { Card, CardContent } from "@/components/ui/card";

const cardStyle = { "--card-spacing": "1.5rem" } as React.CSSProperties;

// Total spent so far this month plus how it compares with the same number
// of days into last month (server/expenses/summary.go's spend_change_percent).
export function SpentThisMonthCard({
  amount,
  changePercent,
  currency,
}: {
  amount: number;
  changePercent: number | null;
  currency: string;
}) {
  return (
    <Card style={cardStyle} className={cn("shadow-(--shadow-elevated)", GLASS)}>
      <CardContent className="flex flex-col gap-1">
        <span className="text-caption2 font-semibold uppercase tracking-wide text-faint">Spent this month</span>
        <span className="mt-1 text-display font-semibold tracking-tight tabular-nums text-foreground">
          <AnimatedNumber value={amount} currency={currency} />
        </span>
        <Comparison changePercent={changePercent} />
      </CardContent>
    </Card>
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
