"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Trash2 } from "lucide-react";
import { type Item, CATEGORIES, TYPE_META, formatPrice, isLinked } from "@/lib/domain";
import type { ItemBinding } from "@/lib/items-api";
import type { IconSelection } from "@/lib/icon-selection";
import { useAuth } from "@/lib/auth-context";
import { useConfirm } from "@/lib/use-confirm";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { CloseButton } from "@/components/ui/close-button";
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

// The item's full detail content - icon above title, properties
// underneath, the "Page" content as the primary body. Every property here
// is Notion-style inline-editable exactly where it's displayed - there is
// no separate "Edit item" mode/form, since that used to duplicate whatever
// it was editing (the read-only property stayed on screen right next to
// the form asking for the same value).
//
// This is pure content with no outer page/sheet chrome - it's rendered
// identically by the standalone /items/[id] page (wrapped in that page's
// own max-w-4xl + breadcrumb) and by the @modal intercepted route (wrapped
// in ItemDetailSheet instead). onClose is only passed by the sheet.
export function ItemDetailBody({
  item,
  header,
  compact,
  onClose,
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
  // Page-only breadcrumb nav, rendered inside this component's own
  // max-w-4xl wrapper rather than a second one in the caller - the sheet
  // route omits it entirely.
  header?: React.ReactNode;
  // The sheet (@modal route) is a narrower panel than the standalone
  // /items/[id] page - true there shrinks the page-scale icon/title/
  // padding down to the same proportions goal-detail-sheet.tsx uses, so
  // an item drawer doesn't render page-sized type in sheet-sized space.
  // The standalone page keeps its full Notion-page scale.
  compact?: boolean;
  onClose?: () => void;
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
  const { confirm, dialog: confirmDialog } = useConfirm();

  async function handleDelete() {
    const confirmed = await confirm({
      title: `Delete "${item.name}"?`,
      description: "This can't be undone.",
      confirmLabel: "Delete",
      destructive: true,
    });
    if (confirmed) {
      onDelete();
      router.push("/items");
    }
  }

  const priceRequired = !isLinked(item) && (item.type === "subscription" || item.type === "obligation");

  return (
    <div className="flex min-w-0 flex-1 flex-col overflow-y-auto">
      {confirmDialog}
      <div
        className={cn(
          "mx-auto flex w-full flex-col",
          compact ? "max-w-xl gap-6 px-5 py-6 md:px-8 md:py-8" : "max-w-4xl gap-8 px-6 py-10 md:px-16 md:py-14",
        )}
      >
        {header}
        {/* Icon and title on one line, same header shape as goals'
            goal-detail-sheet.tsx (compact matches its exact proportions -
            the sheet is that same narrow panel; the standalone page keeps
            its bigger Notion-page scale). Close (sheet only) is the only
            header action - Delete lives in its own "Danger zone" at the
            bottom of the page instead of sitting next to Close, where a
            mis-tap could delete the item while trying to dismiss it. */}
        <div className="flex items-start justify-between gap-4">
          <div className={cn("flex min-w-0 flex-1 items-center", compact ? "gap-3" : "gap-4")}>
            <button
              type="button"
              onClick={() => setIconPickerOpen(true)}
              aria-label="Choose icon"
              className={cn("shrink-0 transition-transform active:scale-95", compact ? "rounded-xl" : "rounded-2xl")}
            >
              <ItemIcon item={item} size={compact ? "lg" : "xl"} />
            </button>
            <InlineEditableText
              value={item.name}
              onSave={(name) => onEdit(buildEditPayload(item, { name }))}
              ariaLabel="Item name"
              className={cn(
                "truncate font-semibold tracking-tight text-foreground",
                compact ? "text-[20px]" : "text-4xl",
              )}
            />
          </div>
          {onClose && <CloseButton onClick={onClose} className="mt-1" />}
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
          <ItemStatCards item={item} onEdit={onEdit} onAdjustStockCount={onAdjustStockCount} />
          <PropertyRow label="Planning">
            <span className="flex items-center gap-1.5">
              <InlineEditableSelect
                value={item.planningVisibility}
                options={[
                  { value: "auto", label: "Auto (recommended)" },
                  { value: "always", label: "Always show" },
                  { value: "never", label: "Never show" },
                ]}
                onSave={(planningVisibility) =>
                  onEdit(buildEditPayload(item, { planningVisibility: planningVisibility as Item["planningVisibility"] }))
                }
                ariaLabel="Planning visibility"
              />
              <InfoTooltip content="Whether this item can appear on Calendar and Due Soon. Auto hides items tracked from a whole category/merchant/keyword, since they have no real due date." />
            </span>
          </PropertyRow>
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
            />
          </PropertyRow>
        </div>

        <ItemStockOverrunPrompt item={item} onExtend={onExtend} onLog={onLog} />

        <ItemQuickActions item={item} onLog={onLog} onAddStock={onAddStock} />

        {/* The description - the primary content, given the most room on
            the screen. A live markdown editor, autosaved on a debounce -
            see item-page-editor.tsx. */}
        <ItemPageEditor
          page={item.page}
          onSave={(page) => onEdit(buildEditPayload(item, { page: page || undefined }))}
        />

        {/* Trailing activity log - one hairline separates it from the page
            body above, not a repeated panel-card pattern. */}
        <div className={cn("border-t border-border", compact ? "pt-6" : "pt-8")}>
          <ItemHistoryTimeline
            item={item}
            onEditHistoryEvent={onEditHistoryEvent}
            onRemoveHistoryEvent={onRemoveHistoryEvent}
            onRemoveHistoryEvents={onRemoveHistoryEvents}
          />
        </div>

        {/* Danger zone - isolated at the very bottom, away from every other
            action on the page (iOS Settings' own convention for
            destructive actions), so Delete can't be mis-tapped in passing. */}
        <div className="flex items-center justify-between gap-4 rounded-xl bg-destructive/5 p-4">
          <div className="flex flex-col gap-0.5">
            <span className="text-[13px] font-medium text-foreground">Delete this item</span>
            <span className="text-[12px] text-muted-foreground">This can&apos;t be undone.</span>
          </div>
          <Button variant="destructive" size="sm" onClick={handleDelete}>
            <Trash2 className="h-3.5 w-3.5" />
            Delete
          </Button>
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
