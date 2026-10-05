import { AnimatedNumber } from "./animated-number";
import { cn } from "@/lib/utils";
import { GLASS } from "./glass";
import { Card, CardContent } from "@/components/ui/card";
import { formatPrice } from "@/lib/domain";

const cardStyle = { "--card-spacing": "1.5rem" } as React.CSSProperties;

// Goals are only labels on money that stays in the account, so the goals
// total is shown as part of the balance (a pill), not subtracted from it.
export function BalanceCard({
  balance,
  pending,
  goals,
  currency,
}: {
  balance: number;
  pending: number;
  goals: number;
  currency: string;
}) {
  return (
    <Card style={cardStyle} className={cn("shadow-(--shadow-elevated)", GLASS)}>
      <CardContent className="flex flex-col gap-1">
        <div className="flex items-center justify-between gap-2">
          <span className="text-caption2 font-semibold uppercase tracking-wide text-faint">Balance</span>
          {goals > 0 && (
            <span
              className="rounded-full px-2 py-0.5 text-caption2 font-medium tabular-nums"
              style={{ backgroundColor: "color-mix(in srgb, var(--goals) 18%, transparent)", color: "var(--goals)" }}
            >
              {formatPrice(goals, currency)} in goals
            </span>
          )}
        </div>
        <span className="mt-1 text-display font-semibold tracking-tight tabular-nums text-foreground">
          <AnimatedNumber value={balance} currency={currency} />
        </span>
        {pending > 0 && (
          <span className="text-caption tabular-nums text-muted-foreground">
            {formatPrice(pending, currency)} pending
          </span>
        )}

        {/* Alternative kept on request: "Free" and "Goals" as two columns
            under the balance, instead of the pill above. Swap in by removing
            the pill and uncommenting this.
        {goals > 0 && (
          <div className="mt-2 grid grid-cols-2 gap-3 border-t border-border pt-2.5 text-caption tabular-nums">
            <div className="flex flex-col">
              <span className="text-muted-foreground">Free</span>
              <span className="font-medium text-foreground">
                {formatPrice(Math.max(0, balance - goals), currency)}
              </span>
            </div>
            <div className="flex flex-col">
              <span className="flex items-center gap-1.5 text-muted-foreground">
                <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: "var(--goals)" }} />
                Goals
              </span>
              <span className="font-medium text-foreground">{formatPrice(goals, currency)}</span>
            </div>
          </div>
        )}
        */}
      </CardContent>
    </Card>
  );
}
