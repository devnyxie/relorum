"use client";

import { useState } from "react";
import { Banknote, CalendarCheck, Folders, Tag } from "lucide-react";
import { type Item, CATEGORIES, TYPE_META, formatPrice, isLinked, relativeLabel, shortDate } from "@/lib/domain";
import type { ItemBinding } from "@/lib/items-api";
import type { IconSelection } from "@/lib/icon-selection";
import { useAuth } from "@/lib/auth-context";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { InfoTooltip } from "@/components/ui/tooltip";
import { ItemIcon } from "./item-icon";
import { IconPickerModal } from "./icon-picker-modal";
import { BankLinksSection } from "./bank-links-section";
import { ItemDetailHeader } from "./item-detail-header";
import { ItemHistoryTimeline } from "./item-history-timeline";
import { ItemPageEditor } from "./item-page-editor";
import { InlineEditableText, InlineEditableSelect } from "./inline-editable";
import { SettingsGroup } from "./settings-group";
import {
  ItemQuickActions,
  ItemStatCards,
  ItemStockOverrunPrompt,
  PropertyRow,
  buildEditPayload,
  type EditPayload,
} from "./item-detail-shared";

export type ItemDetailVariant = "sheet" | "page";

// The item's full detail, rendered identically in the drawer and on the
// standalone /items/[id] page (the deep link). Every property is inline-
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
  onLinkSeries,
  onLinkBinding,
  onUnlinkSeries,
  onUnbind,
  onSetIcon,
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
  onLinkSeries: (seriesId: string) => void;
  onLinkBinding: (binding: ItemBinding) => void;
  onUnlinkSeries: () => void;
  onUnbind: () => void;
  onSetIcon: (selection: IconSelection) => void;
}) {
  const meta = TYPE_META[item.type];
  const { user } = useAuth();
  const currency = user?.currency || "USD";
  const [iconPickerOpen, setIconPickerOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const isSheet = variant === "sheet";
  const priceRequired = !isLinked(item) && (item.type === "subscription" || item.type === "obligation");

  return (
    <div
      className="flex min-w-0 flex-1 flex-col overflow-y-auto"
      onScroll={(e) => setScrolled(e.currentTarget.scrollTop > 4)}
    >
      <ItemDetailHeader
        item={item}
        variant={variant}
        scrolled={scrolled}
        onClose={onClose}
        onOpenFull={onOpenFull}
        onDelete={onDelete}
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
          <PropertyRow label="Type" icon={Tag}>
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
          <PropertyRow label="Category" icon={Folders}>
            <InlineEditableSelect
              value={item.category}
              options={CATEGORIES.map((c) => ({ value: c.name, label: c.name }))}
              onSave={(category) => onEdit(buildEditPayload(item, { category }))}
              ariaLabel="Category"
              className="-ml-2"
            />
          </PropertyRow>
          {!isLinked(item) && (
            <PropertyRow label="Price" icon={Banknote}>
              <InlineEditableText
                value={item.price != null ? String(item.price) : ""}
                displayValue={item.price != null ? formatPrice(item.price, currency) : undefined}
                type="number"
                prefix={<span className="mr-1.5 text-caption2 text-faint">{currency}</span>}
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
                className="-ml-2"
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
                className="-ml-2"
              />
              <InfoTooltip content="Whether this item can appear on Calendar and Due Soon. Auto hides items tracked from a whole category/merchant/keyword, since they have no real due date." />
            </span>
          </PropertyRow>
        </SettingsGroup>

        <ItemPageEditor
          page={item.page}
          onSave={(page) => onEdit(buildEditPayload(item, { page: page || undefined }))}
        />

        <Tabs defaultValue="activity" className="gap-4">
          <TabsList variant="line" className="h-11 w-full justify-start gap-6 border-b border-border p-0">
            <TabsTrigger value="activity" className={detailTabClassName}>
              Activity
            </TabsTrigger>
            <TabsTrigger value="payments" className={detailTabClassName}>
              Payments
            </TabsTrigger>
          </TabsList>
          <TabsContent value="activity">
            <ItemHistoryTimeline
              item={item}
              onEditHistoryEvent={onEditHistoryEvent}
              onRemoveHistoryEvent={onRemoveHistoryEvent}
              onRemoveHistoryEvents={onRemoveHistoryEvents}
            />
          </TabsContent>
          <TabsContent value="payments" className="flex flex-col items-start gap-3">
            <p className="text-callout text-muted-foreground">
              {isLinked(item)
                ? "This item is tracked automatically from your bank payments."
                : "Link a bank payment and purchases are logged for you."}
            </p>
            <BankLinksSection
              item={item}
              onLinkSeries={onLinkSeries}
              onLinkBinding={onLinkBinding}
              onUnlinkSeries={onUnlinkSeries}
              onUnbind={onUnbind}
            />
          </TabsContent>
        </Tabs>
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

const detailTabClassName =
  "h-full flex-none rounded-none px-0 text-callout group-data-horizontal/tabs:after:bottom-0 group-data-[variant=line]/tabs-list:after:bg-accent";

function ItemStatusLine({ item }: { item: Item }) {
  const rel = relativeLabel(item.predictedNext);
  const overdue = rel.endsWith("ago") || rel === "yesterday";
  const soon = rel === "today" || rel === "tomorrow";

  return (
    <div className="flex flex-wrap items-center gap-2 text-callout text-muted-foreground">
      <span>
        Next {shortDate(item.predictedNext)}
        {rel && ` · ${rel}`}
      </span>
      {overdue && <Badge variant="destructive">Overdue</Badge>}
      {soon && <Badge className="bg-accent/15 text-accent">Due soon</Badge>}
    </div>
  );
}
