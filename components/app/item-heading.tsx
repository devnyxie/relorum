"use client";

import { useState } from "react";
import { Link2, PackagePlus, RefreshCw, StickyNote, Trash2 } from "lucide-react";
import { EndIcon, RESUME_ICON } from "@/components/app/item-action-icons";
import {
  type Item,
  type ItemType,
  TYPE_META,
  hasStockRange,
  isBankFed,
  isOutOfStock,
  openEnding,
  shortDate,
  subscriptionRenewalLocked,
} from "@/lib/domain";
import { END_WORDS } from "@/lib/endings";
import { MAX_STOCK_COUNT } from "@/lib/items-api";
import { numericInput } from "@/lib/numeric-input";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { InputGroup, InputGroupInput } from "@/components/ui/input-group";
import { IconTooltip } from "@/components/ui/tooltip";
import { AutosaveText } from "./autosave-field";
import { EditorActions } from "./editor-actions";
import { type EditPayload, buildEditPayload } from "./item-edit-payload";
import { DetailTypeLabel } from "./detail-layout";
import { ItemIcon } from "./item-icon";
import { ItemTagsField } from "./item-tags-field";
import { MoneyAddon } from "./money-addon";

// The top of the item page: the item's identity and what you can do with
// it. A phone gets TouchHeading; everything else, the desktop drawer
// included, StandardHeading. Both trigger the same handlers.

export type HeadingActions = {
  onLog: () => void;
  onRestock: () => void;
  onEnd: () => void;
  onResume: () => void;
  onLinkBank: () => void;
  onNote: () => void;
  onDelete: () => void;
  onPickIcon: () => void;
  onEdit: (input: EditPayload) => Promise<void>;
};

// Ending is offered until the item has an end; then its banner changes it.
const canEnd = (item: Item) => item.lifecycle === "active" && !openEnding(item);

// Whether and how the item can be logged right now.
function logState(item: Item) {
  const lockedUntil = subscriptionRenewalLocked(item) ? item.predictedNext : null;
  const out = isOutOfStock(item);
  return {
    available: item.lifecycle === "active" && !isBankFed(item),
    disabled: lockedUntil !== null || out,
    title: lockedUntil ? `Next renewal can be logged ${shortDate(lockedUntil)}` : out ? "Out of stock - restock first" : undefined,
  };
}

function restockLabel(item: Item) {
  if (item.stockCount >= MAX_STOCK_COUNT) return "Stock limit reached";
  return item.type === "consumable" ? "Restock" : "Add backup";
}

// What the item's Log action records, as a button label.
const LOG_LABEL: Record<ItemType, string> = {
  consumable: "Used one",
  subscription: "Log renewal",
  durable: "Replaced",
  obligation: "Log payment",
};

// Icon, name, then what kind of thing it is and its tags - the one place
// tags show and change.
function Identity({ item, actions, centered }: { item: Item; actions: HeadingActions; centered?: boolean }) {
  const meta = TYPE_META[item.type];
  return (
    <div className={cn("flex min-w-0 gap-3", centered ? "flex-col items-center text-center" : "items-center")}>
      <IconButton item={item} onPick={actions.onPickIcon} size={centered ? "xl" : "md"} />
      <div className={cn("flex min-w-0 flex-1 flex-col gap-1", centered ? "items-center" : "items-start")}>
        <NameField item={item} onEdit={actions.onEdit} className={cn("max-w-full text-title2", centered ? "text-center" : "-ml-2")} />
        <div className={cn("flex flex-wrap items-center gap-x-1 gap-y-1.5", centered && "justify-center")}>
          <DetailTypeLabel label={meta.label} color={meta.colorVar} />
          <ItemTagsField item={item} className={centered ? "justify-center" : undefined} />
        </div>
      </div>
    </div>
  );
}

function IconButton({ item, onPick, size }: { item: Item; onPick: () => void; size: "md" | "xl" }) {
  return (
    <button
      type="button"
      onClick={onPick}
      aria-label="Choose icon"
      className={cn("block shrink-0 rounded-xl transition-transform active:scale-95", item.lifecycle !== "active" && "saturate-0")}
    >
      <ItemIcon item={item} size={size} />
    </button>
  );
}

function NameField({ item, onEdit, className }: { item: Item; onEdit: HeadingActions["onEdit"]; className?: string }) {
  return (
    <AutosaveText
      value={item.name}
      onSave={(name) => onEdit(buildEditPayload(item, { name }))}
      ariaLabel="Item name"
      appearance="plain"
      className={cn("truncate font-bold tracking-tight text-foreground", className)}
    />
  );
}

// Identity, with small buttons beside it where the page is wide and on
// their own row below it where it isn't (the desktop drawer). Delete joins
// them only on the wide page; elsewhere it's in the toolbar's menu, never
// next to Log.
export function StandardHeading({ item, actions }: { item: Item; actions: HeadingActions }) {
  const log = logState(item);
  const active = item.lifecycle === "active";
  const buttons = [
    log.available && (
      <Button key="log" size="sm" onClick={actions.onLog} disabled={log.disabled} title={log.title}>
        <RefreshCw />
        {LOG_LABEL[item.type]}
      </Button>
    ),
    hasStockRange(item) && active && (
      <Button key="restock" size="sm" variant="outline" onClick={actions.onRestock} disabled={item.stockCount >= MAX_STOCK_COUNT}>
        <PackagePlus />
        {restockLabel(item)}
      </Button>
    ),
    canEnd(item) && (
      <Button key="end" size="sm" variant={item.type === "subscription" ? "warning" : "outline"} onClick={actions.onEnd}>
        <EndIcon type={item.type} />
        {END_WORDS[item.type].action}
      </Button>
    ),
  ].filter(Boolean);

  return (
    <header className="flex flex-col gap-4 @3xl:flex-row @3xl:items-center @3xl:justify-between @3xl:gap-6">
      <Identity item={item} actions={actions} />
      <div className={cn("shrink-0 flex-wrap items-center gap-1.5", buttons.length ? "flex" : "hidden @3xl:flex")}>
        {buttons}
        <IconTooltip
          label="Delete item"
          side="bottom"
          render={
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label="Delete item"
              onClick={actions.onDelete}
              className="hidden text-muted-foreground hover:text-destructive @3xl:inline-flex"
            />
          }
        >
          <Trash2 />
        </IconTooltip>
      </div>
    </header>
  );
}

// A phone: the item centred, then round actions sized for a thumb - only
// what can be done right now, each named by what it does. A bank-followed
// item logs itself, so it has no Log or Link here.
export function TouchHeading({ item, actions }: { item: Item; actions: HeadingActions }) {
  const log = logState(item);
  const active = item.lifecycle === "active";
  const buttons = [
    log.available && (
      <RoundAction
        key="log"
        icon={<RefreshCw />}
        label={LOG_LABEL[item.type]}
        primary
        disabled={log.disabled}
        title={log.title}
        onClick={actions.onLog}
      />
    ),
    hasStockRange(item) && active && (
      <RoundAction
        key="restock"
        icon={<PackagePlus />}
        label={restockLabel(item)}
        disabled={item.stockCount >= MAX_STOCK_COUNT}
        onClick={actions.onRestock}
      />
    ),
    !isBankFed(item) && active && <RoundAction key="link" icon={<Link2 />} label="Link bank" onClick={actions.onLinkBank} />,
    <RoundAction key="note" icon={<StickyNote />} label="Add note" onClick={actions.onNote} />,
    canEnd(item) && (
      <RoundAction
        key="end"
        icon={<EndIcon type={item.type} />}
        label={END_WORDS[item.type].action}
        tone={item.type === "subscription" ? "warning" : undefined}
        onClick={actions.onEnd}
      />
    ),
    item.lifecycle !== "active" && (
      <RoundAction key="resume" icon={<RESUME_ICON />} label={END_WORDS[item.type].resume} onClick={actions.onResume} />
    ),
  ]
    .filter(Boolean)
    .slice(0, 4);

  return (
    <div className="flex flex-col gap-5">
      <Identity item={item} actions={actions} centered />
      <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${buttons.length}, minmax(0, 1fr))` }}>
        {buttons}
      </div>
    </div>
  );
}

function RoundAction({
  icon,
  label,
  primary,
  disabled,
  title,
  tone,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  primary?: boolean;
  tone?: "warning";
  disabled?: boolean;
  title?: string;
  onClick: () => void;
}) {
  const filled = primary && !disabled;
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      className={cn(
        "flex flex-col items-center gap-1.5 rounded-2xl px-1 py-3 text-center text-footnote leading-tight transition-colors disabled:opacity-40 [&_svg]:size-5",
        filled
          ? "bg-accent text-accent-foreground"
          : tone === "warning"
            ? "bg-warning/10 text-warning ring-1 ring-warning/20 hover:bg-warning/15"
            : "bg-card text-accent ring-1 ring-foreground/8 hover:bg-muted",
      )}
    >
      {icon}
      <span className={filled || tone ? undefined : "text-foreground"}>{label}</span>
    </button>
  );
}

// Logs a real stock purchase (quantity + optional price) - unlike the stock
// count correction in Details, it lands in History and, if priced, in spend.
export function AddStockForm({
  item,
  onSave,
  onCancel,
}: {
  item: Item;
  onSave: (quantity: number, price?: number) => void;
  onCancel: () => void;
}) {
  const [quantity, setQuantity] = useState("1");
  const [price, setPrice] = useState("");
  const maxAddable = MAX_STOCK_COUNT - item.stockCount;
  const parsedQuantity = quantity.trim() === "" ? null : parseInt(quantity, 10);
  const quantityValid = parsedQuantity !== null && parsedQuantity > 0 && parsedQuantity <= maxAddable;
  const parsedPrice = price.trim() === "" ? null : Number(price);
  const priceValid = price.trim() === "" || (parsedPrice !== null && !Number.isNaN(parsedPrice) && parsedPrice >= 0);

  return (
    <div className="flex w-full flex-col gap-1.5 rounded-xl bg-card p-2 ring-1 ring-foreground/10">
      <div className="flex items-center gap-2">
        <Input autoFocus aria-label="Quantity" value={quantity} {...numericInput("integer", setQuantity)} placeholder="Qty" />
        <InputGroup>
          <MoneyAddon currency={item.currency} />
          <InputGroupInput aria-label="Price" value={price} {...numericInput("decimal", setPrice)} placeholder="Price (optional)" />
        </InputGroup>
      </div>
      <EditorActions
        saveLabel="Add"
        saveDisabled={!quantityValid || !priceValid}
        onSave={() => onSave(parsedQuantity!, parsedPrice ?? undefined)}
        onCancel={onCancel}
      />
    </div>
  );
}
