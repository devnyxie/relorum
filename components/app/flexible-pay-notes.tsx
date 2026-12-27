"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { FlexibleEarlyPay, FlexiblePaydayMoved } from "@/lib/bank-api";
import { formatPrice, shortDate } from "@/lib/domain";
import { answerIncomePay } from "@/lib/income-api";
import { shortSchedule } from "@/lib/pay-schedule";
import { saveWithFeedback } from "@/lib/save";

// Pay that came well before its date may be that date's pay or extra (a
// bonus, a 13th salary); only the user knows. Until they say, Flexible
// counts it as the pay, the reading that never promises too much.
export function EarlyPayQuestion({
  earlyPay,
  currency,
  onAnswered,
}: {
  earlyPay: FlexibleEarlyPay;
  currency: string;
  onAnswered: () => Promise<void> | void;
}) {
  const [saving, setSaving] = useState(false);
  const answer = async (isPay: boolean) => {
    setSaving(true);
    const ok = await saveWithFeedback(() => answerIncomePay(earlyPay.income_id, earlyPay.transaction_id, isPay));
    if (ok) await onAnswered();
    setSaving(false);
  };
  return (
    <div className="flex flex-col gap-2.5 rounded-lg bg-raised px-3 py-3 text-footnote">
      <p className="leading-relaxed text-foreground">
        {formatPrice(parseFloat(earlyPay.amount), currency)} came on {shortDate(earlyPay.date)}. We&rsquo;re counting it as
        your {shortDate(earlyPay.due)} pay. Was it?
      </p>
      <div className="flex gap-2">
        <Button size="sm" disabled={saving} onClick={() => answer(true)}>
          Yes, my pay
        </Button>
        <Button size="sm" variant="outline" disabled={saving} onClick={() => answer(false)}>
          No, it was extra
        </Button>
      </div>
    </div>
  );
}

export function PaydayMovedNote({ moved, onEditPayday }: { moved: FlexiblePaydayMoved; onEditPayday: () => void }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-lg bg-raised px-3 py-3 text-footnote">
      <p className="leading-relaxed text-foreground">
        Your pay has been coming on a new day lately: {shortSchedule({ ...moved, weekend_rule: "stays" }).toLowerCase()}.
      </p>
      <Button size="sm" variant="outline" className="shrink-0" onClick={onEditPayday}>
        Update
      </Button>
    </div>
  );
}
