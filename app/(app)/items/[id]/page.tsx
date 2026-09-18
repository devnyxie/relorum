"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useAppState } from "@/lib/app-state";
import { ItemDetailView } from "@/components/app/item-detail-view";
import { DotMatrixLoader } from "@/components/ui/dot-matrix-loader";

// A client component, not an RSC: items are fetched once into client state
// by lib/use-items.ts (there's no single-item server endpoint), so this
// page reads from the same shared store the mini panel already does.
export default function ItemDetailPage() {
  const { id } = useParams<{ id: string }>();
  const {
    items,
    loading,
    editItem,
    editHistoryEvent,
    removeHistoryEvent,
    removeHistoryEvents,
    removeItem,
    linkSeries,
    linkBinding,
    unlinkSeries,
    unbind,
    extendInterval,
    addStock,
    adjustStockCount,
    setLogModalItemId,
    setIcon,
  } = useAppState();

  const item = items.find((i) => i.id === id);

  if (loading) {
    return (
      <div className="flex flex-1 items-center justify-center text-muted-foreground">
        <DotMatrixLoader size={28} />
      </div>
    );
  }

  if (!item) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-2 text-center">
        <p className="text-[14px] text-foreground">Item not found</p>
        <p className="text-[12px] text-muted-foreground">It may have been deleted.</p>
        <Link href="/items" className="mt-2 text-[12px] text-accent hover:underline">
          Back to items
        </Link>
      </div>
    );
  }

  return (
    <ItemDetailView
      item={item}
      onLog={() => setLogModalItemId(item.id)}
      onExtend={() => extendInterval(item.id)}
      onAddStock={(quantity, price) => addStock(item.id, quantity, price)}
      onAdjustStockCount={(count) => adjustStockCount(item.id, count)}
      onEdit={(input) => editItem(item.id, input)}
      onEditHistoryEvent={(eventId, input) => editHistoryEvent(item.id, eventId, input)}
      onRemoveHistoryEvent={(eventId) => removeHistoryEvent(item.id, eventId)}
      onRemoveHistoryEvents={(eventIds) => removeHistoryEvents(item.id, eventIds)}
      onDelete={() => removeItem(item.id)}
      onLinkSeries={(seriesId) => linkSeries(item.id, seriesId)}
      onLinkBinding={(binding) => linkBinding(item.id, binding)}
      onUnlinkSeries={() => unlinkSeries(item.id)}
      onUnbind={() => unbind(item.id)}
      onSetIcon={(selection) => setIcon(item.id, selection)}
    />
  );
}
