import { ChevronRight } from "lucide-react";
import { accountLabel, type Account } from "@/lib/accounts-api";
import type { FlexibleSummary } from "@/lib/bank-api";
import { formatPrice, shortDate, withYear } from "@/lib/domain";
import { byLow } from "@/lib/flexible-sum";
import { cn } from "@/lib/utils";
import { wishName, type Wish } from "@/lib/wishes-api";

export interface FlexibleDetailsProps {
  flexible: FlexibleSummary;
  currency: string;
  accounts: Account[];
  wishes: Wish[];
}

export function BalanceDetails({ flexible, currency, accounts }: FlexibleDetailsProps) {
  return (
    <>
      {accounts
        .filter((a) => !a.excluded && a.balance !== null)
        .map((a) => (
          <Line key={a.id} label={accountLabel(a, accounts)} value={formatPrice(parseFloat(a.balance!) * (a.primaryRate ?? 1), currency)} />
        ))}
      {byLow(flexible, flexible.income_due).map((i) => (
        <Line key={`${i.name}-${i.due}`} date={i.due} label={i.name} value={`+${formatPrice(parseFloat(i.amount), currency)}`} />
      ))}
    </>
  );
}

export function BillsDetails({ flexible, currency }: FlexibleDetailsProps) {
  const notCounted = [
    ...flexible.bills_due.filter((b) => b.due > flexible.low_date).map((b) => ({ name: b.name, next: b.due })),
    ...flexible.bills_not_due,
  ];
  return (
    <>
      {byLow(flexible, flexible.bills_due).map((b) => (
        <Line
          key={`${b.id}-${b.due}`}
          date={b.due}
          label={b.name || "Bill"}
          note={b.tracked ? undefined : "not tracked"}
          value={formatPrice(parseFloat(b.amount), currency)}
        />
      ))}
      {notCounted.length > 0 && (
        <details className="group text-caption text-muted-foreground">
          <summary className="flex min-h-8 cursor-pointer list-none items-center gap-1 transition-colors hover:text-foreground">
            {notCounted.length} not counted
            <ChevronRight className="size-3.5 transition-transform group-open:rotate-90" aria-hidden />
          </summary>
          <div className="flex flex-col gap-1">
            {notCounted.map((b, i) => (
              <span key={i}>
                <span className="text-foreground">{b.name || "Bill"}</span> · {b.next ? `due ${withYear(b.next)}` : "no payment yet"}
              </span>
            ))}
          </div>
        </details>
      )}
    </>
  );
}

export function EverydayDetails({ flexible, currency }: FlexibleDetailsProps) {
  const { days, money_out, bills, wishes, moved, one_offs } = flexible.everyday;
  const less = [
    { label: "Bills", amount: bills },
    { label: "Wishes bought", amount: wishes },
    { label: "Money moved to people or accounts", amount: moved },
    ...one_offs.map((o) => ({ label: o.name || "Payment", note: `one-off, ${shortDate(o.date)}`, amount: o.amount })),
  ].filter((line) => parseFloat(line.amount) !== 0);
  return (
    <>
      <Line label={`Money out, last ${days} days`} value={formatPrice(parseFloat(money_out), currency)} />
      {less.map((line, i) => (
        <Line key={i} {...line} value={taken(parseFloat(line.amount), currency)} />
      ))}
      <Line label={`Left, over ${days} days`} value={`${formatPrice(parseFloat(flexible.daily_rate), currency)} a day`} strong />
    </>
  );
}

export function MarginDetails({ flexible }: FlexibleDetailsProps) {
  return (
    <p className="leading-relaxed text-muted-foreground">
      Some days cost more than others. This covers a busier stretch than usual over{" "}
      {flexible.low_days === 1 ? "1 day" : `${flexible.low_days} days`}, going by how much your last {flexible.everyday.days}{" "}
      days varied.
    </p>
  );
}

export function WishesDetails({ wishes, currency }: FlexibleDetailsProps) {
  return wishes
    .filter((w) => !w.outcome && parseFloat(w.progress) > 0)
    .map((w) => <Line key={w.id} label={wishName(w)} value={formatPrice(parseFloat(w.progress) * (w.primaryRate ?? 1), currency)} />);
}

// Taken off the total; one that came in goes the other way.
export const taken = (amount: number, currency: string) => `${amount < 0 ? "+" : "−"}${formatPrice(Math.abs(amount), currency)}`;

function Line({ date, label, note, value, strong = false }: { date?: string; label: string; note?: string; value: string; strong?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <span className={cn("min-w-0 text-foreground", strong && "font-medium")}>
        {date && <span className="inline-block w-13 tabular-nums text-muted-foreground">{shortDate(date)}</span>}
        {label}
        {note && <span className="text-caption text-muted-foreground"> · {note}</span>}
      </span>
      <span className={cn("shrink-0 tabular-nums text-foreground", strong && "font-medium")}>{value}</span>
    </div>
  );
}
