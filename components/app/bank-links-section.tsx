"use client";

import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { type Item, formatPrice } from "@/lib/domain";
import type { PaymentSeries } from "@/lib/bank-api";
import type { ItemBinding } from "@/lib/items-api";
import { useAuth } from "@/lib/auth-context";
import { LinkPaymentModal } from "./link-payment-modal";

export function BankLinksSection({
  item,
  onLinkSeries,
  onLinkBinding,
  onUnlinkSeries,
  onUnbind,
  variant = "panel",
}: {
  item: Item;
  onLinkSeries: (seriesId: string) => void;
  onLinkBinding: (binding: ItemBinding) => void;
  onUnlinkSeries: () => void;
  onUnbind: () => void;
  variant?: "panel" | "page";
}) {
  const [adding, setAdding] = useState(false);
  const { user } = useAuth();
  const currency = user?.currency || "USD";

  function selectSeries(s: PaymentSeries) {
    onLinkSeries(s.id);
    setAdding(false);
  }

  function selectBinding(b: ItemBinding) {
    onLinkBinding(b);
    setAdding(false);
  }

  // A binding-tracked item (category/merchant/keyword) already has its own
  // linking mechanism - offering to also link one specific series here
  // would violate the DB's "at most one linking mechanism" constraint, so
  // this action hides for it the same way it already does once a series
  // is linked.
  const canLink = !item.bankLink && !item.binding;

  if (variant === "page") {
    return (
      <>
        <BankBindingChip item={item} currency={currency} onUnlinkSeries={onUnlinkSeries} onUnbind={onUnbind} />
        {canLink && (
          <button
            type="button"
            onClick={() => setAdding(true)}
            className="text-[13px] text-muted-foreground transition-colors hover:text-foreground"
          >
            + Link a payment
          </button>
        )}
        <LinkPaymentModal
          item={item}
          open={adding}
          onClose={() => setAdding(false)}
          onSelect={selectSeries}
          onSelectBinding={selectBinding}
        />
      </>
    );
  }

  const panelChip = item.binding ? (
    <div className="flex min-w-0 flex-1 items-center justify-between gap-2 rounded-md border border-border px-2.5 py-2">
      <span className="min-w-0 flex-1 truncate text-[12px] text-foreground">
        {item.binding.kind === "category" && `Category: ${item.binding.category}`}
        {item.binding.kind === "merchant" && (item.binding.merchantName ?? "Merchant")}
        {item.binding.kind === "keyword" && `Keyword: "${item.binding.keyword}"`}
      </span>
      <span className="shrink-0 text-[12px] tabular-nums text-muted-foreground">
        {formatPrice(item.binding.amountMean, currency)} · {item.binding.occurrenceCount}×
      </span>
      <button
        type="button"
        aria-label="Remove binding"
        onClick={onUnbind}
        className="shrink-0 text-muted-foreground transition-colors hover:text-destructive"
      >
        <Trash2 className="h-3.5 w-3.5" />
      </button>
    </div>
  ) : item.bankLink ? (
    <div className="flex min-w-0 flex-1 items-center justify-between gap-2 rounded-md border border-border px-2.5 py-2">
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
  ) : null;

  return (
    <div className="border-t border-border px-4 py-3">
      <div className="flex items-center justify-between">
        <h3 className="text-[11px] font-medium uppercase tracking-widest text-faint">
          Linked bank payment
        </h3>
        {canLink && (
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

      {panelChip && <div className="mt-2">{panelChip}</div>}

      <LinkPaymentModal
        item={item}
        open={adding}
        onClose={() => setAdding(false)}
        onSelect={selectSeries}
        onSelectBinding={selectBinding}
      />
    </div>
  );
}

// A dedicated, compact rendering for the page's "Bank" property row - the
// panel's chip above is a bordered mini-card sized to fill a 300px rail;
// dropped into a plain property-row value it either stretches empty-looking
// across the page or clashes with the row's borderless layout. This sizes
// to its own content (inline-flex, no flex-1/justify-between) and reads as
// a pill inline with the rest of the row, not a nested card.
function BankBindingChip({
  item,
  currency,
  onUnlinkSeries,
  onUnbind,
}: {
  item: Item;
  currency: string;
  onUnlinkSeries: () => void;
  onUnbind: () => void;
}) {
  if (item.binding) {
    const label =
      item.binding.kind === "category"
        ? `Category: ${item.binding.category}`
        : item.binding.kind === "merchant"
          ? (item.binding.merchantName ?? "Merchant")
          : `Keyword: "${item.binding.keyword}"`;
    return (
      <div className="inline-flex max-w-full items-center gap-2 rounded-full border border-border px-3 py-1">
        <span className="min-w-0 truncate text-[12px] text-foreground">{label}</span>
        <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">
          {formatPrice(item.binding.amountMean, currency)} · {item.binding.occurrenceCount}×
        </span>
        <button
          type="button"
          aria-label="Remove binding"
          onClick={onUnbind}
          className="shrink-0 text-muted-foreground transition-colors hover:text-destructive"
        >
          <Trash2 className="h-3 w-3" />
        </button>
      </div>
    );
  }

  if (item.bankLink) {
    return (
      <div className="inline-flex max-w-full items-center gap-2 rounded-full border border-border px-3 py-1">
        <span className="min-w-0 truncate text-[12px] text-foreground">{item.bankLink.displayName}</span>
        <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">
          {item.bankLink.amountVaries ? "~" : ""}
          {formatPrice(item.bankLink.amountMean, item.bankLink.currency)}
        </span>
        <button
          type="button"
          aria-label="Remove link"
          onClick={onUnlinkSeries}
          className="shrink-0 text-muted-foreground transition-colors hover:text-destructive"
        >
          <Trash2 className="h-3 w-3" />
        </button>
      </div>
    );
  }

  return null;
}
