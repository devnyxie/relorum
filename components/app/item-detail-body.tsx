"use client";

import { useState } from "react";
import { TYPE_META } from "@/lib/domain";
import type { ItemDetailProps } from "@/lib/use-item-detail";
import { saveWithFeedback } from "@/lib/save";
import { cn } from "@/lib/utils";
import { ItemIcon } from "./item-icon";
import { IconPickerModal } from "./icon-picker-modal";
import { ItemBankSection } from "./item-bank-section";
import { ItemDetailHeader } from "./item-detail-header";
import { useScrolled } from "./sheet-toolbar";
import { ItemHistoryTimeline } from "./item-history-timeline";
import { ItemPageEditor } from "./item-page-editor";
import { AutosaveText } from "./autosave-field";
import { ItemTagsField } from "./item-tags-field";
import { SettingsSection } from "./settings/settings-list";
import { DetailIdentity, DetailTypeLabel } from "./detail-layout";
import { CancelSubscriptionDialog, SubscriptionLifecycleNotices } from "./subscription-lifecycle";
import {
  ItemHero,
  ItemQuickActions,
  ItemScheduleSection,
  ItemStockOverrunPrompt,
  buildEditPayload,
} from "./item-detail-shared";

export type ItemDetailVariant = "sheet" | "page";

// The item's full detail, rendered identically in the drawer and on the
// standalone /tracked/[id] page (the deep link), on the shared detail layout
// (detail-layout.tsx). Every property is inline-editable where it's shown -
// there is no separate edit mode.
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
  onCancelSubscription,
  onUndoCancelSubscription,
  onResubscribe,
}: ItemDetailProps & {
  variant: ItemDetailVariant;
  onClose?: () => void;
  onOpenFull?: () => void;
}) {
  const meta = TYPE_META[item.type];
  const [iconPickerOpen, setIconPickerOpen] = useState(false);
  // Open with the paid-until date to suggest, or undefined for the default.
  const [cancelling, setCancelling] = useState<{ paidUntil?: string } | null>(null);
  const { scrolled, onScroll } = useScrolled();
  const isSheet = variant === "sheet";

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
        onSetPlanning={(planningVisibility) => onEdit(buildEditPayload(item, { planningVisibility }))}
      />
      <div
        className={cn(
          "mx-auto flex w-full flex-col",
          isSheet ? "max-w-xl gap-7 px-5 pb-8 pt-2 md:px-8" : "max-w-4xl gap-8 px-6 pb-10 pt-8 md:px-16 md:pb-14",
        )}
      >
        <DetailIdentity
          size={variant}
          icon={
            <button
              type="button"
              onClick={() => setIconPickerOpen(true)}
              aria-label="Choose icon"
              className={cn("block transition-transform active:scale-95", isSheet ? "rounded-xl" : "rounded-2xl")}
            >
              <ItemIcon item={item} size={isSheet ? "lg" : "xl"} />
            </button>
          }
          name={
            <AutosaveText
              value={item.name}
              onSave={(name) => onEdit(buildEditPayload(item, { name }))}
              ariaLabel="Item name"
              appearance="plain"
              className={cn("truncate font-semibold tracking-tight text-foreground", isSheet ? "text-title2" : "text-4xl")}
            />
          }
          meta={
            <>
              <DetailTypeLabel label={meta.label} color={meta.colorVar} />
              <ItemTagsField item={item} />
            </>
          }
        />

        <ItemHero item={item} onEdit={onEdit} />

        {item.type === "subscription" && (
          <SubscriptionLifecycleNotices
            item={item}
            onMarkCancelled={(paidUntil) => setCancelling({ paidUntil })}
            onUndoCancel={onUndoCancelSubscription}
            onResubscribe={onResubscribe}
            onRemoveCharge={onRemoveHistoryEvent}
          />
        )}

        <ItemStockOverrunPrompt item={item} onExtend={onExtend} onLog={onLog} />

        <ItemQuickActions
          item={item}
          onLog={onLog}
          onAddStock={onAddStock}
          onMarkCancelled={() => setCancelling({})}
        />

        <ItemScheduleSection item={item} onEdit={onEdit} onAdjustStockCount={onAdjustStockCount} />

        <SettingsSection title="Source">
          <ItemBankSection item={item} onFollow={onFollow} onUnfollow={onUnfollow} onAddCharges={onAddCharges} />
        </SettingsSection>

        <SettingsSection title="Notes">
          <ItemPageEditor
            page={item.page}
            onSave={(page) => onEdit(buildEditPayload(item, { page: page || undefined }))}
          />
        </SettingsSection>

        <SettingsSection title="History">
          <ItemHistoryTimeline
            item={item}
            onEditHistoryEvent={onEditHistoryEvent}
            onRemoveHistoryEvent={onRemoveHistoryEvent}
            onRemoveHistoryEvents={onRemoveHistoryEvents}
          />
        </SettingsSection>
      </div>
      {item.type === "subscription" && (
        <CancelSubscriptionDialog
          open={cancelling !== null}
          item={item}
          paidUntil={cancelling?.paidUntil}
          onSave={onCancelSubscription}
          onClose={() => setCancelling(null)}
        />
      )}
      <IconPickerModal
        name={item.name}
        open={iconPickerOpen}
        onClose={() => setIconPickerOpen(false)}
        onSelect={(selection) => {
          saveWithFeedback(() => onSetIcon(selection));
          setIconPickerOpen(false);
        }}
        currentIconKey={item.iconKey}
        currentCustomIconId={item.customIconId}
      />
    </div>
  );
}
