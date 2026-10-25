"use client";

import { usePrimaryCurrency } from "@/lib/auth-context";
import { formatWholePrice } from "@/lib/domain";
import { cn } from "@/lib/utils";

// The display rule for one amount: it shows in its own currency, and this
// adds what it's worth in the primary currency beside it - rounded, since
// it moves with the rate every day. Nothing when the currencies match or no
// rate covers it.
export function ApproxPrimary({
  amount,
  currency,
  rate,
  className,
}: {
  amount: number;
  currency: string;
  rate: number | null;
  className?: string;
}) {
  const primary = usePrimaryCurrency();
  if (currency === primary || rate == null || primary === "") return null;
  return <span className={cn("tabular-nums text-faint", className)}>≈ {formatWholePrice(amount * rate, primary)}</span>;
}
