"use client";

import { useEffect, useState } from "react";
import { ChevronDown, Search, X } from "lucide-react";
import { getLinkablePaymentSeries, passesLinkQualityBar } from "@/lib/items-api";
import type { PaymentSeries } from "@/lib/bank-api";
import type { Item } from "@/lib/domain";
import { normalizeForSearch, cn } from "@/lib/utils";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogClose, DialogBody } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { SeriesRow } from "./payment-series-row";
import { groupByMerchant } from "./add-item-series-picker";

// Post-hoc "link a payment to this already-existing item" flow, opened
// from detail-panel.tsx's BankLinksSection "+" button. Distinct from
// add-item-series-picker.tsx's AddItemSeriesPicker (creation-time flow,
// selecting a series there creates a brand-new item pre-linked to it) -
// this one only ever calls onSelect with a series to link onto `item`,
// which already has its own identity, so there's no "track this whole
// merchant as a binding" action here the way the creation picker has.
//
// Mounted unconditionally by BankLinksSection (never `{adding && <.../>}`)
// so Base UI's Dialog primitive stays mounted across opens/closes and its
// exit transition actually plays - see add-item-modal.tsx's same note.
export function LinkPaymentModal({
  item,
  open,
  onClose,
  onSelect,
}: {
  item: Item;
  open: boolean;
  onClose: () => void;
  onSelect: (series: PaymentSeries) => void;
}) {
  const [query, setQuery] = useState("");
  const [candidates, setCandidates] = useState<PaymentSeries[] | null>(null);
  const [expandedKey, setExpandedKey] = useState<string | null>(null);

  // Re-seed on every open, same reason add-item-modal.tsx's dialog does -
  // this component's own state doesn't reset for free on close since the
  // Dialog stays mounted.
  useEffect(() => {
    if (!open) return;
    setQuery("");
    setExpandedKey(null);
    setCandidates(null);
    getLinkablePaymentSeries()
      .then(setCandidates)
      .catch(() => setCandidates([]));
  }, [open]);

  const trimmedQuery = normalizeForSearch(query.trim());
  const searching = trimmedQuery.length > 0;
  const filtered = (candidates ?? []).filter((s) => {
    if (searching) return normalizeForSearch(s.displayName).includes(trimmedQuery);
    return passesLinkQualityBar(s, item.type);
  });
  const groups = groupByMerchant(filtered);

  function selectSeries(s: PaymentSeries) {
    onSelect(s);
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent size="md">
        <DialogHeader>
          <DialogTitle>Link a payment to &quot;{item.name}&quot;</DialogTitle>
          <DialogClose>
            <X className="h-4 w-4" />
          </DialogClose>
        </DialogHeader>

        <DialogBody>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-faint" />
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search your recurring payments…"
              className="w-full rounded-md border border-border bg-card py-2 pr-3 pl-9 text-[13px] text-foreground placeholder:text-faint focus:border-accent focus:outline-none"
            />
          </div>

          <div className="flex max-h-72 flex-col gap-1 overflow-y-auto">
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
                  return <SeriesRow key={key} series={members[0]} onSelect={selectSeries} />;
                }
                const expanded = expandedKey === key;
                return (
                  <div key={key} className="flex flex-col gap-1">
                    <button
                      type="button"
                      onClick={() => setExpandedKey(expanded ? null : key)}
                      className="flex items-center justify-between gap-2 rounded-md px-2.5 py-2 text-left text-[13px] text-foreground transition-colors hover:bg-raised"
                    >
                      <span className="min-w-0 flex-1 truncate">{members[0].displayName}</span>
                      <span className="flex shrink-0 items-center gap-1.5 text-faint">
                        {members.length} patterns
                        <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", expanded && "rotate-180")} />
                      </span>
                    </button>
                    {expanded && (
                      <div className="ml-4 flex flex-col gap-1 border-l border-border pl-2.5">
                        {members.map((s) => (
                          <SeriesRow key={s.id} series={s} onSelect={selectSeries} />
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}

            {candidates !== null && candidates.length === 0 && (
              <p className="px-2.5 py-2 text-[12px] text-faint">
                No recurring payments detected yet. Connect a bank account or check back after your next sync.
              </p>
            )}

            {candidates !== null && candidates.length > 0 && filtered.length === 0 && (
              <p className="px-2.5 py-2 text-[12px] text-faint">
                {searching ? `No match for "${query.trim()}".` : "Nothing recurring enough yet - try searching."}
              </p>
            )}
          </div>
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}
