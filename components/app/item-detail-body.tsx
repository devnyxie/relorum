"use client";

import { useEffect, useId, useState } from "react";
import { openEnding } from "@/lib/domain";
import type { ItemDetailProps } from "@/lib/use-item-detail";
import { itemPhotos } from "@/lib/items-api";
import { saveWithFeedback } from "@/lib/save";
import { cn } from "@/lib/utils";
import { LinkBankDialog } from "./link-bank/link-bank-dialog";
import { DetailCover } from "./detail-cover";
import { DetailSection } from "./detail-layout";
import { IconPickerModal } from "./icon-picker-modal";
import { useDeleteItem } from "./item-delete";
import { ItemDetailHeader } from "./item-detail-header";
import { ItemDetails } from "./item-details";
import { buildEditPayload } from "./item-edit-payload";
import { AddStockForm, type HeadingActions, StandardHeading, TouchHeading } from "./item-heading";
import { ItemHistory } from "./item-history";
import { ItemMetrics } from "./item-metrics";
import { EndBanner, EndDialog, resumeItem } from "./item-ending";
import { itemColor } from "./item-icon";
import { ItemNotices } from "./item-notices";
import { ChargeQuestions } from "./charge-questions";
import { ItemNotesField } from "./item-notes-field";
import { useScrolled } from "./sheet-toolbar";

export type ItemDetailVariant = "sheet" | "page";

// Round thumb-sized actions only where there's a thumb and little room; a
// mouse gets the compact heading even in the narrow drawer.
const TOUCH_NARROW = "hidden pointer-coarse:@max-3xl:block";
const OTHERWISE = "pointer-coarse:@max-3xl:hidden";

// The item's detail, in the drawer and on its own page (/tracked/[id]). One
// layout that follows the space it's given (a size container), not the
// window (see TOUCH_NARROW for the heading). Below: notices, two
// headline cards, details, notes, history. Everything edits in place.
export function ItemDetailBody({
  item,
  variant,
  active = true,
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
  onAnswer,
  onUpdateRule,
  onAddCharges,
  onSetIcon,
  onSetPhoto,
  onRemovePhoto,
  onSetPinned,
  onEnd,
  onChangeEnding,
  onRemoveEnding,
  onResume,
}: ItemDetailProps & {
  variant: ItemDetailVariant;
  // False while a drawer keeps its last item for the exit.
  active?: boolean;
  onClose?: () => void;
  onOpenFull?: () => void;
}) {
  const [iconPickerOpen, setIconPickerOpen] = useState(false);
  const [bankPickerOpen, setBankPickerOpen] = useState(false);
  const [addingStock, setAddingStock] = useState(false);
  // Open with an end date to suggest, or undefined for the default.
  const [ending, setEnding] = useState<{ suggestedEnd?: string } | null>(null);
  const { scrolled, onScroll } = useScrolled();
  const { requestDelete, dialog: deleteDialog } = useDeleteItem(item, onDelete);
  const notesId = useId();
  const page = variant === "page";
  const framed = !!item.photo;
  const over = item.lifecycle !== "active";
  const canEnd = !openEnding(item);

  // A half-filled restock shouldn't follow the drawer to another item.
  useEffect(() => setAddingStock(false), [item.id]);

  const resume = () => resumeItem(item, onRemoveEnding, onResume);

  const actions: HeadingActions = {
    onLog,
    onRestock: () => setAddingStock(true),
    onEnd: () => setEnding({}),
    onResume: resume,
    onLinkBank: () => setBankPickerOpen(true),
    onNote: () => {
      const field = document.getElementById(notesId);
      field?.scrollIntoView({ behavior: "smooth", block: "center" });
      field?.focus({ preventScroll: true });
    },
    onDelete: requestDelete,
    onPickIcon: () => setIconPickerOpen(true),
    onEdit,
  };

  // An item that's over steps its numbers and record back; its notes don't.
  const quiet = cn("flex flex-col gap-7 transition-[opacity,filter]", over && "opacity-55 saturate-0");

  const cover = (
    <DetailCover
      key={item.id}
      photo={item.photo ? { ...item.photo, src: itemPhotos.url(item.id, item.photo, "full") } : null}
      color={itemColor(item)}
      active={active}
      onSet={onSetPhoto}
      onRemove={onRemovePhoto}
      className={cn(over && "saturate-0", page && "rounded-2xl", !page && framed && "mx-5 w-[calc(100%-2.5rem)]")}
    />
  );

  return (
    <div className="@container flex min-w-0 flex-1 flex-col overflow-y-auto" onScroll={onScroll}>
      <ItemDetailHeader
        item={item}
        variant={variant}
        scrolled={scrolled}
        onClose={onClose}
        onOpenFull={onOpenFull}
        onDelete={onDelete}
        onSetPinned={onSetPinned}
        onEnd={canEnd ? () => setEnding({}) : undefined}
      />
      {!page && cover}
      <div
        className={cn(
          "mx-auto flex w-full max-w-4xl flex-col gap-7 px-5 pb-10 @3xl:px-8",
          (page || framed) && "pt-5",
          page && "[--detail-edge:var(--background)]",
        )}
      >
        {page && <div className={framed ? "-mb-2" : "-mb-7"}>{cover}</div>}
        <div className={cn(TOUCH_NARROW, page && "px-4")}>
          <TouchHeading item={item} actions={actions} />
        </div>
        <div className={cn(OTHERWISE, page && "px-4")}>
          <StandardHeading item={item} actions={actions} />
        </div>

        {addingStock && (
          <AddStockForm
            item={item}
            onSave={(quantity, price) => {
              onAddStock(quantity, price);
              setAddingStock(false);
            }}
            onCancel={() => setAddingStock(false)}
          />
        )}

        <EndBanner item={item} onResume={resume} onChange={() => setEnding({})} actionClassName={OTHERWISE} />
        <ItemNotices
          item={item}
          onEnd={(suggestedEnd) => setEnding({ suggestedEnd })}
          onResume={onResume}
          onRemoveCharge={onRemoveHistoryEvent}
          onExtend={onExtend}
          onLog={onLog}
        />
        <ChargeQuestions item={item} onAnswer={onAnswer} onUpdateRule={onUpdateRule} />

        <div className={quiet}>
          <ItemMetrics item={item} onEdit={onEdit} />
          <ItemDetails
            item={item}
            onEdit={onEdit}
            onAdjustStockCount={onAdjustStockCount}
            onLinkBank={() => setBankPickerOpen(true)}
            onUnfollow={onUnfollow}
            onUpdateRule={onUpdateRule}
          />
        </div>

        <DetailSection title="Notes">
          <ItemNotesField
            id={notesId}
            notes={item.page}
            onSave={(page) => onEdit(buildEditPayload(item, { page: page || undefined }))}
          />
        </DetailSection>

        <div className={quiet}>
          <ItemHistory
            item={item}
            onLog={onLog}
            onEditEvent={onEditHistoryEvent}
            onRemoveEvent={onRemoveHistoryEvent}
            onRemoveEvents={onRemoveHistoryEvents}
          />
        </div>
      </div>

      {deleteDialog}
      <EndDialog
        open={ending !== null}
        item={item}
        suggestedEnd={ending?.suggestedEnd}
        onEnd={onEnd}
        onChange={onChangeEnding}
        onRemove={onRemoveEnding}
        onClose={() => setEnding(null)}
      />
      <LinkBankDialog
        item={item}
        open={bankPickerOpen}
        onClose={() => setBankPickerOpen(false)}
        onFollow={onFollow}
        onUnfollow={onUnfollow}
        onAddCharges={onAddCharges}
      />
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
