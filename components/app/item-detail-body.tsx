"use client";

import { useState } from "react";
import { Banknote, CalendarCheck, Landmark, Shapes, Tags } from "lucide-react";
import { type Item, TYPE_META, dueStatus, formatPrice, isBankFed, relativeLabel, shortDate } from "@/lib/domain";
import type { IconSelection } from "@/lib/icon-selection";
import { useCurrency } from "@/lib/auth-context";
import { cn } from "@/lib/utils";
import { InfoTooltip } from "@/components/ui/tooltip";
import { PropertyRow } from "@/components/ui/property-row";
import { ItemIcon } from "./item-icon";
import { IconPickerModal } from "./icon-picker-modal";
import { ItemBankSection } from "./item-bank-section";
import { ItemDetailHeader } from "./item-detail-header";
import { useScrolled } from "./sheet-toolbar";
import { ItemHistoryTimeline } from "./item-history-timeline";
import { ItemPageEditor } from "./item-page-editor";
import { InlineEditableText, InlineEditableSelect } from "./inline-editable";
import { ItemTagsField } from "./item-tags-field";
import { SettingsGroup } from "./settings-group";
import {
  ItemQuickActions,
  ItemStatCards,
  ItemStockOverrunPrompt,
  buildEditPayload,
  type EditPayload,
} from "./item-detail-shared";

export type ItemDetailVariant = "sheet" | "page";

// The item's full detail, rendered identically in the drawer and on the
// standalone /tracked/[id] page (the deep link). Every property is inline-
// editable where it's shown - there is no separate edit mode.
export function ItemDetailBody({
  item,
  variant,
  onClose,
  onOpenFull,
  onLog,
  onExtend,
  onAddStock,
  onAdjustStockCount,
  onEdit,
  onEditHistoryEvent,
  onRemoveHistoryEvent,
  onRemoveHistoryEvents,
  onDelete,
  onFollow,
  onUnfollow,
  onAddCharges,
  onSetIcon,
  onSetPinned,
}: {
  item: Item;
  variant: ItemDetailVariant;
  onClose?: () => void;
  onOpenFull?: () => void;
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
  onFollow: (source: { seriesId: string } | { merchantId: string }) => void;
  onUnfollow: (ruleId: string) => void;
  onAddCharges: (transactionIds: string[]) => void;
  onSetIcon: (selection: IconSelection) => void;
  onSetPinned: (pinned: boolean) => void;
}) {
  const meta = TYPE_META[item.type];
  const currency = useCurrency();
  const [iconPickerOpen, setIconPickerOpen] = useState(false);
  const { scrolled, onScroll } = useScrolled();
  const isSheet = variant === "sheet";
  const priceRequired = !isBankFed(item) && (item.type === "subscription" || item.type === "obligation");

  return (
    <div className="flex min-w-0 flex-1 flex-col overflow-y-auto" onScroll={onScroll}>
      <ItemDetailHeader
        item={item}
        variant={variant}
        scrolled={scrolled}
        onClose={onClose}
        onOpenFull={onOpenFull}
        onDelete={onDelete}
        onSetPinned={onSetPinned}
      />
      <div
        className={cn(
          "mx-auto flex w-full flex-col",
          isSheet ? "max-w-xl gap-6 px-5 pb-8 pt-4 md:px-8" : "max-w-4xl gap-8 px-6 pb-10 pt-8 md:px-16 md:pb-14",
        )}
      >
        <div className="flex flex-col gap-3">
          <div className={cn("flex min-w-0 items-center", isSheet ? "gap-3" : "gap-4")}>
            <button
              type="button"
              onClick={() => setIconPickerOpen(true)}
              aria-label="Choose icon"
              className={cn("shrink-0 transition-transform active:scale-95", isSheet ? "rounded-xl" : "rounded-2xl")}
            >
              <ItemIcon item={item} size={isSheet ? "lg" : "xl"} />
            </button>
            <InlineEditableText
              value={item.name}
              onSave={(name) => onEdit(buildEditPayload(item, { name }))}
              ariaLabel="Item name"
              appearance="plain"
              className={cn(
                "truncate font-semibold text-foreground",
                isSheet ? "text-title2 tracking-tight" : "text-4xl tracking-tight",
              )}
            />
          </div>
          <ItemStatusLine item={item} />
        </div>

        <ItemStockOverrunPrompt item={item} onExtend={onExtend} onLog={onLog} />

        <ItemQuickActions item={item} onLog={onLog} onAddStock={onAddStock} />

        <SettingsGroup>
          <PropertyRow label="Type" icon={Shapes}>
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
          <PropertyRow label="Tags" icon={Tags}>
            <ItemTagsField item={item} />
          </PropertyRow>
          <PropertyRow label="Tracking" icon={Landmark}>
            <ItemBankSection item={item} onFollow={onFollow} onUnfollow={onUnfollow} onAddCharges={onAddCharges} />
          </PropertyRow>
          {!isBankFed(item) && (
            <PropertyRow label="Price" icon={Banknote}>
              <InlineEditableText
                value={item.price != null ? String(item.price) : ""}
                displayValue={item.price != null ? formatPrice(item.price, currency) : undefined}
                type="number"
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
          <PropertyRow label="Planning" icon={CalendarCheck}>
            <span className="flex items-center gap-1.5">
              <InlineEditableSelect
                value={item.planningVisibility}
                options={[
                  { value: "auto", label: "Auto" },
                  { value: "always", label: "Always" },
                  { value: "never", label: "Never" },
                ]}
                onSave={(planningVisibility) =>
                  onEdit(buildEditPayload(item, { planningVisibility: planningVisibility as Item["planningVisibility"] }))
                }
                ariaLabel="Planning visibility"
                />
              <InfoTooltip content="Whether this item can appear on Calendar and Due Soon. Auto hides items tracked from a whole category/merchant/keyword, since they have no real due date." />
            </span>
          </PropertyRow>
        </SettingsGroup>

        <ItemPageEditor
          page={item.page}
          onSave={(page) => onEdit(buildEditPayload(item, { page: page || undefined }))}
        />

        <section className="flex flex-col gap-3">
          <h2 className="text-callout font-medium text-foreground">Activity</h2>
          <ItemHistoryTimeline
            item={item}
            onEditHistoryEvent={onEditHistoryEvent}
            onRemoveHistoryEvent={onRemoveHistoryEvent}
            onRemoveHistoryEvents={onRemoveHistoryEvents}
          />
        </section>
      </div>
      <IconPickerModal
        name={item.name}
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

function ItemStatusLine({ item }: { item: Item }) {
  const { days, tone } = dueStatus(item);
  const when = shortDate(item.predictedNext);

  return (
    <p className="text-callout text-muted-foreground">
      {tone === "overdue" ? (
        <>
          <span className="font-medium text-destructive">
            Overdue by {-days} {days === -1 ? "day" : "days"}.
          </span>{" "}
          It was due {when}.
        </>
      ) : days === 0 ? (
        <>
          Due <span className="font-medium text-accent">today</span>.
        </>
      ) : (
        <>
          Due{" "}
          <span className={cn("font-medium", tone === "soon" ? "text-accent" : "text-foreground")}>
            {relativeLabel(item.predictedNext)}
          </span>
          , on {when}.
        </>
      )}
    </p>
  );
}
