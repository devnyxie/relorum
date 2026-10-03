"use client";

import { useEffect, useState } from "react";
import { ChevronDown, Search } from "lucide-react";
import { getLinkablePaymentSeries, passesLinkQualityBar } from "@/lib/items-api";
import type { PaymentSeries } from "@/lib/bank-api";
import type { ItemType } from "@/lib/domain";
import { normalizeForSearch } from "@/lib/utils";
import { Skeleton } from "@/components/ui/skeleton";
import { ItemIcon } from "./item-icon";
import { SeriesRow } from "./payment-series-row";

// Several payment_series rows can share one merchant_id when the same
// merchant's per-visit amount varies too much to cluster into a single
// series (see server/payments/series.go's amountToleranceRatio) - a
// convenience store or grocery run is the common case. Grouping here
// collapses those into one card instead of showing what looks like several
// duplicate merchants. A series with no merchant_id (no specific-merchant
// pattern matched) keys on its own id, same as today - it never groups
// with anything else.
export function groupByMerchant(list: PaymentSeries[]): PaymentSeries[][] {
  const order: string[] = [];
  const groups = new Map<string, PaymentSeries[]>();
  for (const s of list) {
    const key = s.merchantId ?? s.id;
    const existing = groups.get(key);
    if (existing) existing.push(s);
    else {
      groups.set(key, [s]);
      order.push(key);
    }
  }
  return order.map((key) => groups.get(key)!);
}

// Inline search/select over a user's detected recurring payments, mounted
// as the default (first-class) view when the Add Item modal opens - see
// add-item-modal.tsx. Mirrors link-payment-modal.tsx's picker (fetch once,
// filter in-memory per keystroke, no debounce - the candidate list is
// inherently small, dozens at most) but this one selects-to-collapse the
// creation form instead of linking an already-existing item, and its
// merchant-group header offers a primary "track this whole merchant"
// action that only makes sense at creation time.
export function AddItemSeriesPicker({
  itemType,
  onSelect,
  onTrackMerchant,
  autoFocusSearch,
}: {
  // Used only to apply the type-aware quality bar to the un-searched
  // default view - the modal's current `type` selection, defaulting to
  // "obligation" (see add-item-modal.tsx) since bank-detected payments skew
  // recurring bills.
  itemType: ItemType;
  onSelect: (series: PaymentSeries) => void;
  // Fired by a merchant group's primary action - "track this whole
  // merchant" (a binding, see server/db/migrations/00012_item_bindings.sql)
  // rather than picking one specific amount band. This is the default,
  // one-click action for a multi-series merchant now; picking a single
  // band moves behind a secondary expand toggle below.
  onTrackMerchant: (merchantId: string, displayName: string) => void;
  // Only true on desktop width - autofocusing on mobile pops the keyboard
  // and jumps the viewport the instant this tab is opened.
  autoFocusSearch: boolean;
}) {
  const [query, setQuery] = useState("");
  const [candidates, setCandidates] = useState<PaymentSeries[] | null>(null);
  const [expandedKey, setExpandedKey] = useState<string | null>(null);

  useEffect(() => {
    getLinkablePaymentSeries()
      .then(setCandidates)
      .catch(() => setCandidates([]));
  }, []);

  const trimmedQuery = normalizeForSearch(query.trim());
  const searching = trimmedQuery.length > 0;
  const filtered = (candidates ?? []).filter((s) => {
    if (searching) return normalizeForSearch(s.displayName).includes(trimmedQuery);
    return passesLinkQualityBar(s, itemType);
  });
  const groups = groupByMerchant(filtered);

  return (
    <div className="flex flex-col gap-2">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-faint" />
        <input
          autoFocus={autoFocusSearch}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search your recurring payments…"
          className="w-full rounded-md border border-border bg-card py-2 pr-3 pl-9 text-footnote text-foreground placeholder:text-faint focus:border-accent focus:outline-none"
        />
      </div>

      <div className="flex flex-col gap-1 rounded-lg border border-border/60 bg-card/30 p-2">
        {candidates === null && (
          <div className="flex flex-col gap-1.5 py-1">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-9" />
            ))}
          </div>
        )}

        {candidates !== null &&
          groups.map((members) => {
            const key = members[0].merchantId ?? members[0].id;
            if (members.length === 1) {
              return <SeriesRow key={key} series={members[0]} onSelect={onSelect} />;
            }
            // Grouped rows are only ever keyed by a real merchantId (see
            // groupByMerchant - an ungrouped series falls back to keying on
            // its own id, which never lands here since members.length > 1
            // implies at least two series shared a real merchantId).
            const merchantId = members[0].merchantId!;
            const expanded = expandedKey === key;
            return (
              <div key={key} className="flex flex-col gap-1">
                <div className="flex items-center gap-1 rounded-md transition-colors hover:bg-raised">
                  <button
                    type="button"
                    onClick={() => onTrackMerchant(merchantId, members[0].displayName)}
                    className="flex min-w-0 flex-1 items-center gap-2.5 py-2 pl-2.5 text-left text-footnote text-foreground transition-transform active:scale-[0.98]"
                  >
                    <ItemIcon
                      item={{ name: members[0].displayName, category: "Household", type: "obligation" }}
                      size="sm"
                      className="shrink-0"
                    />
                    <span className="min-w-0 flex-1 truncate">{members[0].displayName}</span>
                    <span className="shrink-0 text-faint">{members.length}×</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setExpandedKey(expanded ? null : key)}
                    aria-label={expanded ? "Hide individual amounts" : "Track one specific amount instead"}
                    className="shrink-0 rounded-md p-2 text-faint transition-colors hover:text-foreground"
                  >
                    <ChevronDown className={`h-3.5 w-3.5 transition-transform ${expanded ? "rotate-180" : ""}`} />
                  </button>
                </div>
                {expanded && (
                  <div className="ml-4 flex flex-col gap-1 border-l border-border pl-2.5">
                    {members.map((s) => (
                      <SeriesRow key={s.id} series={s} onSelect={onSelect} />
                    ))}
                  </div>
                )}
              </div>
            );
          })}

        {candidates !== null && candidates.length === 0 && (
          <p className="px-2.5 py-2 text-caption text-faint">
            No recurring payments detected yet. Connect a bank account or check back after your next sync.
          </p>
        )}

        {candidates !== null && candidates.length > 0 && filtered.length === 0 && (
          <p className="px-2.5 py-2 text-caption text-faint">
            {searching ? `No match for "${query.trim()}".` : "Nothing recurring enough yet - try searching."}
          </p>
        )}
      </div>
    </div>
  );
}
