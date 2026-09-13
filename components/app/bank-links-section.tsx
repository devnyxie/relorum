"use client";

import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { type Item, formatPrice } from "@/lib/domain";
import type { PaymentSeries } from "@/lib/bank-api";
import { useAuth } from "@/lib/auth-context";
import { LinkPaymentModal } from "./link-payment-modal";

export function BankLinksSection({
  item,
  onLinkSeries,
  onUnlinkSeries,
}: {
  item: Item;
  onLinkSeries: (seriesId: string) => void;
  onUnlinkSeries: () => void;
}) {
  const [adding, setAdding] = useState(false);
  const { user } = useAuth();
  const currency = user?.currency || "USD";

  function selectSeries(s: PaymentSeries) {
    onLinkSeries(s.id);
    setAdding(false);
  }

  return (
    <div className="border-t border-border px-4 py-3">
      <div className="flex items-center justify-between">
        <h3 className="text-[11px] font-medium uppercase tracking-widest text-faint">
          Linked bank payment
        </h3>
        {/* A binding-tracked item (category/merchant/keyword) already has
            its own linking mechanism - offering to also link one specific
            series here would violate the DB's "at most one linking
            mechanism" constraint, so this action hides for it the same way
            it already does once a series is linked. */}
        {!item.bankLink && !item.binding && (
          <button
            type="button"
            onClick={() => setAdding(true)}
            className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-card hover:text-foreground"
            aria-label="Link a payment"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {item.binding && (
        <div className="mt-2 flex items-center justify-between gap-2 rounded-md border border-border px-2.5 py-2">
          <span className="min-w-0 flex-1 truncate text-[12px] text-foreground">
            {item.binding.kind === "category" && `Category: ${item.binding.category}`}
            {item.binding.kind === "merchant" && (item.binding.merchantName ?? "Merchant")}
            {item.binding.kind === "keyword" && `Keyword: "${item.binding.keyword}"`}
          </span>
          <span className="shrink-0 text-[12px] tabular-nums text-muted-foreground">
            {formatPrice(item.binding.amountMean, currency)} · {item.binding.occurrenceCount}×
          </span>
        </div>
      )}

      {item.bankLink && (
        <div className="mt-2 flex items-center justify-between gap-2 rounded-md border border-border px-2.5 py-2">
          <span className="min-w-0 flex-1 truncate text-[12px] text-foreground">
            {item.bankLink.displayName}
          </span>
          <span className="shrink-0 text-[12px] tabular-nums text-muted-foreground">
            {item.bankLink.amountVaries ? "~" : ""}
            {formatPrice(item.bankLink.amountMean, item.bankLink.currency)}
          </span>
          <button
            type="button"
            aria-label="Remove link"
            onClick={onUnlinkSeries}
            className="shrink-0 text-muted-foreground transition-colors hover:text-destructive"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      <LinkPaymentModal item={item} open={adding} onClose={() => setAdding(false)} onSelect={selectSeries} />
    </div>
  );
}
