"use client";

import { useRouter } from "next/navigation";
import Link from "next/link";
import { useState } from "react";
import { ChevronRight, Trash2 } from "lucide-react";
import { type Item, CATEGORIES, TYPE_META, formatPrice, isLinked } from "@/lib/domain";
import type { ItemBinding } from "@/lib/items-api";
import type { IconSelection } from "@/lib/icon-selection";
import { useAuth } from "@/lib/auth-context";
import { Button } from "@/components/ui/button";
import { InfoTooltip } from "@/components/ui/tooltip";
import { ItemIcon } from "./item-icon";
import { IconPickerModal } from "./icon-picker-modal";
import { BankLinksSection } from "./bank-links-section";
import { ItemHistoryTimeline } from "./item-history-timeline";
import { ItemPageEditor } from "./item-page-editor";
import { InlineEditableText, InlineEditableSelect } from "./inline-editable";
import {
  ItemQuickActions,
  ItemStatCards,
  ItemStockOverrunPrompt,
  PropertyRow,
  buildEditPayload,
  type EditPayload,
} from "./item-detail-shared";

// The full item page - a real document page (icon above title, properties
// underneath, the "Page" content as the primary body), not the mini side
// panel's markup stretched wide. Every property here is Notion-style
// inline-editable exactly where it's displayed - there is no separate
// "Edit item" mode/form, since that used to duplicate whatever it was
// editing (the read-only property stayed on screen right next to the
// form asking for the same value).
export function ItemDetailView({
  item,
  onLog,
  onExtend,
  onAddStock,
  onAdjustStockCount,
  onEdit,
  onEditHistoryEvent,
  onRemoveHistoryEvent,
  onRemoveHistoryEvents,
  onDelete,
  onLinkSeries,
  onLinkBinding,
  onUnlinkSeries,
  onUnbind,
  onSetIcon,
}: {
  item: Item;
  onLog: () => void;
  onExtend: () => void;
  onAddStock: (quantity?: number, price?: number) => void;
  onAdjustStockCount: (count: number) => void;
  onEdit: (input: EditPayload) => void;
  onEditHistoryEvent: (
    eventId: string,
    input: { occurredAt: string; price?: number; notes?: string },
  ) => void;
  onRemoveHistoryEvent: (eventId: string) => void;
  onRemoveHistoryEvents: (eventIds: string[]) => void;
  onDelete: () => void;
  onLinkSeries: (seriesId: string) => void;
  onLinkBinding: (binding: ItemBinding) => void;
  onUnlinkSeries: () => void;
  onUnbind: () => void;
  onSetIcon: (selection: IconSelection) => void;
}) {
  const router = useRouter();
  const meta = TYPE_META[item.type];
  const { user } = useAuth();
  const currency = user?.currency || "USD";
  const [iconPickerOpen, setIconPickerOpen] = useState(false);

  function handleDelete() {
    if (window.confirm(`Delete "${item.name}"? This can't be undone.`)) {
      onDelete();
      router.push("/items");
    }
  }

  const priceRequired = !isLinked(item) && (item.type === "subscription" || item.type === "obligation");

  return (
    <div className="flex min-w-0 flex-1 flex-col overflow-y-auto">
      <div className="mx-auto flex w-full max-w-4xl flex-col gap-8 px-6 py-10 md:px-16 md:py-14">
        <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Link href="/items" className="transition-colors hover:text-foreground">
            Items
          </Link>
          <ChevronRight className="h-3 w-3 shrink-0 text-faint" />
          <span className="truncate text-foreground">{item.name}</span>
        </nav>

        {/* Icon above title, Notion-page style. Delete is the only header
            action now - it's a distinct destructive action, not a data
            edit, so it stays explicit rather than becoming "inline". */}
        <div className="flex items-start justify-between gap-4">
          <div className="flex min-w-0 flex-1 flex-col items-start gap-4">
            <button
              type="button"
              onClick={() => setIconPickerOpen(true)}
              aria-label="Choose icon"
              className="rounded-2xl transition-transform active:scale-95"
            >
              <ItemIcon item={item} size="xl" />
            </button>
            <InlineEditableText
              value={item.name}
              onSave={(name) => onEdit(buildEditPayload(item, { name }))}
              ariaLabel="Item name"
              className="text-4xl font-semibold tracking-tight text-foreground"
            />
          </div>
          <div className="flex shrink-0 items-center gap-1 pt-1">
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={`Delete "${item.name}"`}
              onClick={handleDelete}
              className="hover:bg-destructive/10 hover:text-destructive"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>

        {/* Properties - a plain property list, each value editable right
            where it's shown. No card, no separate edit mode. */}
        <div className="flex flex-col divide-y divide-border/60">
          <PropertyRow label="Category">
            <InlineEditableSelect
              value={item.category}
              options={CATEGORIES.map((c) => ({ value: c.name, label: c.name }))}
              onSave={(category) => onEdit(buildEditPayload(item, { category }))}
              ariaLabel="Category"
            />
          </PropertyRow>
          <PropertyRow label="Type">
            <span className="flex items-center gap-1.5">
              <span
                className="flex items-center gap-1.5 font-medium capitalize"
                style={{ color: meta.colorVar }}
              >
                <span className="size-1.5 shrink-0 rounded-full" style={{ backgroundColor: meta.colorVar }} />
                {meta.label}
              </span>
              <InfoTooltip content="Type is fixed when an item is created and can't be changed - it determines how recurrence and stock are tracked." />
            </span>
          </PropertyRow>
          <ItemStatCards item={item} variant="page" onEdit={onEdit} onAdjustStockCount={onAdjustStockCount} />
          {!isLinked(item) && (
            <PropertyRow label="Price">
              <InlineEditableText
                value={item.price != null ? String(item.price) : ""}
                displayValue={item.price != null ? formatPrice(item.price, currency) : undefined}
                type="number"
                prefix={<span className="mr-1.5 text-2xs text-faint">{currency}</span>}
                parse={(raw) => {
                  const trimmed = raw.trim();
                  if (trimmed === "") return priceRequired ? null : "";
                  const parsed = Number(trimmed);
                  return Number.isNaN(parsed) || parsed < 0 ? null : trimmed;
                }}
                onSave={(price) =>
                  onEdit(buildEditPayload(item, { price: price === "" ? undefined : Number(price) }))
                }
                ariaLabel="Price"
              />
            </PropertyRow>
          )}
          <PropertyRow label="Bank">
            <BankLinksSection
              item={item}
              onLinkSeries={onLinkSeries}
              onLinkBinding={onLinkBinding}
              onUnlinkSeries={onUnlinkSeries}
              onUnbind={onUnbind}
              variant="page"
            />
          </PropertyRow>
        </div>

        <ItemStockOverrunPrompt item={item} onExtend={onExtend} onLog={onLog} variant="page" />

        <ItemQuickActions item={item} onLog={onLog} onAddStock={onAddStock} variant="page" />

        {/* The page - the primary content, given the most room on the
            screen. A live-preview markdown editor (headings/lists/`code`/
            GitHub-style callouts render as you type), autosaved on a
            debounce - see item-page-editor.tsx. */}
        <ItemPageEditor
          page={item.page}
          onSave={(page) => onEdit(buildEditPayload(item, { page: page || undefined }))}
        />

        {/* Trailing activity log - one hairline separates it from the page
            body above, not a repeated panel-card pattern. */}
        <div className="border-t border-border pt-8">
          <ItemHistoryTimeline
            item={item}
            onEditHistoryEvent={onEditHistoryEvent}
            onRemoveHistoryEvent={onRemoveHistoryEvent}
            onRemoveHistoryEvents={onRemoveHistoryEvents}
          />
        </div>
      </div>
      <IconPickerModal
        open={iconPickerOpen}
        onClose={() => setIconPickerOpen(false)}
        onSelect={(selection) => {
          onSetIcon(selection);
          setIconPickerOpen(false);
        }}
        currentIconKey={item.iconKey}
        currentCustomIconId={item.customIconId}
      />
    </div>
  );
}
