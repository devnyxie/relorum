"use client";

import { useEffect, useState } from "react";
import { X } from "lucide-react";
import type { ItemBinding } from "@/lib/items-api";
import type { PaymentSeries } from "@/lib/bank-api";
import type { Item } from "@/lib/domain";
import { cn } from "@/lib/utils";
import { useAuth } from "@/lib/auth-context";
import { useIsDesktop } from "@/lib/use-is-desktop";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogClose, DialogBody } from "@/components/ui/dialog";
import { AddItemSeriesPicker } from "./add-item-series-picker";
import { CategoryBindingPicker, KeywordBindingPicker } from "./item-binding-picker";

// Post-hoc "link a payment (or pattern) to this already-existing item"
// flow, opened from detail-panel.tsx's BankLinksSection "+" button.
// Mirrors add-item-modal.tsx's four ways to pick a binding (minus Manual,
// which doesn't apply - the item already exists), but every pick here
// commits immediately and closes the dialog instead of staging into a
// name/type form, since there's no new item to name.
//
// Mounted unconditionally by BankLinksSection (never `{adding && <.../>}`)
// so Base UI's Dialog primitive stays mounted across opens/closes and its
// exit transition actually plays - see add-item-modal.tsx's same note.
type Mode = "series" | "category" | "keyword";

export function LinkPaymentModal({
  item,
  open,
  onClose,
  onSelect,
  onSelectBinding,
}: {
  item: Item;
  open: boolean;
  onClose: () => void;
  onSelect: (series: PaymentSeries) => void;
  onSelectBinding: (binding: ItemBinding) => void;
}) {
  const { user } = useAuth();
  const currency = user?.currency || "USD";
  const isDesktop = useIsDesktop();
  const [mode, setMode] = useState<Mode>("series");

  // Re-seed on every open, same reason add-item-modal.tsx's dialog does -
  // this component's own state doesn't reset for free on close since the
  // Dialog stays mounted.
  useEffect(() => {
    if (!open) return;
    setMode("series");
  }, [open]);

  function commitBinding(binding: ItemBinding) {
    onSelectBinding(binding);
  }

  const MODE_TABS: { key: Mode; label: string }[] = [
    { key: "series", label: "Payment" },
    { key: "category", label: "Category" },
    { key: "keyword", label: "Keyword" },
  ];

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent size="md">
        <DialogHeader>
          <DialogTitle>Link a payment to &quot;{item.name}&quot;</DialogTitle>
          <DialogClose>
            <X className="h-4 w-4" />
          </DialogClose>
        </DialogHeader>

        {/* A fixed body height (not just a minimum) keeps the dialog's
            footprint stable across tabs, same reasoning as
            add-item-modal.tsx's own DialogBody. */}
        <DialogBody className="h-150 max-md:h-[min(37.5rem,calc(100dvh-12rem))]">
          <div className="flex shrink-0 gap-1 rounded-lg border border-border p-1">
            {MODE_TABS.map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setMode(tab.key)}
                className={cn(
                  "flex-1 rounded-md px-2.5 py-1.5 text-caption font-medium transition-colors",
                  mode === tab.key
                    ? "bg-accent/15 text-accent"
                    : "text-muted-foreground hover:bg-raised hover:text-foreground",
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto">
            {mode === "series" && (
              <AddItemSeriesPicker
                itemType={item.type}
                onSelect={onSelect}
                onTrackMerchant={(merchantId) => commitBinding({ kind: "merchant", merchantId })}
                autoFocusSearch={isDesktop === true}
              />
            )}

            {mode === "category" && <CategoryBindingPicker onSelect={(b) => commitBinding(b)} />}

            {mode === "keyword" && (
              <KeywordBindingPicker
                onSelect={(b) => commitBinding(b)}
                autoFocusSearch={isDesktop === true}
                currency={currency}
                submitLabel="Link this keyword"
              />
            )}
          </div>
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}
