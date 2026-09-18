"use client";

import { ArrowUpRight, X } from "lucide-react";
import { type Item, TYPE_META } from "@/lib/domain";
import type { ItemBinding } from "@/lib/items-api";
import { ItemIcon } from "./item-icon";
import { BankLinksSection } from "./bank-links-section";
import { MarkdownView } from "./markdown-view";
import { ItemQuickActions, ItemStatCards, ItemStockOverrunPrompt } from "./item-detail-shared";

// The mini side panel: a quick-glance summary plus one-tap actions (Log,
// Restock). Anything deeper - the full edit form, history, delete - lives
// on the item's own page now (item-detail-view.tsx), reached via the
// "Open in full" icon next to the close button.
export function DetailPanel({
  item,
  onClose,
  onLog,
  onExtend,
  onAddStock,
  onLinkSeries,
  onLinkBinding,
  onUnlinkSeries,
  onUnbind,
  onOpenFull,
}: {
  item: Item;
  onClose: () => void;
  onLog: () => void;
  onExtend: () => void;
  onAddStock: (quantity?: number, price?: number) => void;
  onLinkSeries: (seriesId: string) => void;
  onLinkBinding: (binding: ItemBinding) => void;
  onUnlinkSeries: () => void;
  onUnbind: () => void;
  onOpenFull: () => void;
}) {
  const meta = TYPE_META[item.type];

  return (
    <aside className="flex h-full w-[300px] shrink-0 flex-col border-l border-border bg-surface duration-200 ease-out animate-in slide-in-from-right">
      {/* Keyed by item.id so only this inner content remounts (and gets its
          own quick fade) when the selected item changes - the <aside>
          itself stays mounted across a switch, so its slide-in-from-right
          above only plays on a genuine open, not on every click. */}
      <div key={item.id} className="flex min-h-0 flex-1 flex-col animate-content-fade overflow-y-auto">
        {/* Header - a soft wash of the item's own TYPE_META color grounds the
            panel in which of the four variations (consumable/durable/
            subscription/obligation) this is; that color coding is a binding
            convention app-wide (see PRODUCT.md), not decoration here. */}
        <div
          className="relative border-b border-border p-5"
          style={{
            backgroundImage: `radial-gradient(120% 100% at 12% 0%, color-mix(in oklab, ${meta.colorVar} 16%, transparent), transparent 65%)`,
          }}
        >
          <div className="absolute right-3 top-3 flex items-center gap-1.5">
            <button
              type="button"
              onClick={onOpenFull}
              className="flex items-center gap-1 rounded-md border border-border bg-surface px-2 py-1 text-[11px] font-medium text-muted-foreground shadow-sm transition-colors hover:border-accent/40 hover:text-foreground"
            >
              <ArrowUpRight className="h-3.5 w-3.5" />
              Open in full
            </button>
            <button
              type="button"
              aria-label="Close panel"
              onClick={onClose}
              className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-card hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <ItemIcon item={item} size="lg" />

          <h2 className="mt-3 text-[17px] font-semibold tracking-tight text-foreground">{item.name}</h2>
          <div className="mt-1.5 flex min-w-0 items-center gap-1.5 text-[12px]">
            <span
              className="flex shrink-0 items-center gap-1.5 font-medium capitalize"
              style={{ color: meta.colorVar }}
            >
              <span className="size-1.5 shrink-0 rounded-full" style={{ backgroundColor: meta.colorVar }} />
              {meta.label}
            </span>
            <span className="shrink-0 text-faint">·</span>
            <span className="min-w-0 truncate text-muted-foreground">{item.category}</span>
          </div>
        </div>

        <ItemStatCards item={item} />
        <ItemStockOverrunPrompt item={item} onExtend={onExtend} onLog={onLog} />

        {/* Grows to fill whatever room is actually free in the panel
            (flexbox gives every other sibling its natural size first, then
            hands this one the rest) instead of a fixed preview height next
            to a separate blank spacer - and scrolls on its own once real
            content exceeds that, rather than truncating. */}
        <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-2">
          <MarkdownView content={item.page} compact />
        </div>

        <BankLinksSection
          item={item}
          onLinkSeries={onLinkSeries}
          onLinkBinding={onLinkBinding}
          onUnlinkSeries={onUnlinkSeries}
          onUnbind={onUnbind}
        />

        <ItemQuickActions item={item} onLog={onLog} onAddStock={onAddStock} />
      </div>
    </aside>
  );
}
