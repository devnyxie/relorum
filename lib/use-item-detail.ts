"use client";

import { useAppState } from "./app-state";
import type { ItemBinding } from "./items-api";
import type { IconSelection } from "./icon-selection";
import type { EditPayload } from "@/components/app/item-detail-shared";

// Everything ItemDetailBody needs besides `onClose` - one place owning this
// wiring so the standalone /items/[id] page and the @modal intercepted
// sheet render identically instead of each re-destructuring the same ~15
// callbacks from useAppState().
export type ItemDetailProps = {
  item: import("./domain").Item;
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
};

export type ItemDetailResult =
  | { status: "loading" }
  | { status: "not-found" }
  | ({ status: "ready" } & ItemDetailProps);

export function useItemDetail(id: string): ItemDetailResult {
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

  if (loading) return { status: "loading" };
  if (!item) return { status: "not-found" };

  return {
    status: "ready",
    item,
    onLog: () => setLogModalItemId(item.id),
    onExtend: () => extendInterval(item.id),
    onAddStock: (quantity, price) => addStock(item.id, quantity, price),
    onAdjustStockCount: (count) => adjustStockCount(item.id, count),
    onEdit: (input) => editItem(item.id, input),
    onEditHistoryEvent: (eventId, input) => editHistoryEvent(item.id, eventId, input),
    onRemoveHistoryEvent: (eventId) => removeHistoryEvent(item.id, eventId),
    onRemoveHistoryEvents: (eventIds) => removeHistoryEvents(item.id, eventIds),
    onDelete: () => removeItem(item.id),
    onLinkSeries: (seriesId) => linkSeries(item.id, seriesId),
    onLinkBinding: (binding) => linkBinding(item.id, binding),
    onUnlinkSeries: () => unlinkSeries(item.id),
    onUnbind: () => unbind(item.id),
    onSetIcon: (selection) => setIcon(item.id, selection),
  };
}
