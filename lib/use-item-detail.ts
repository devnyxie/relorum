"use client";

import { useAppState } from "./app-state";
import type { IconSelection } from "./icon-selection";
import type { ShopSource } from "./items-api";
import type { EditPayload } from "@/components/app/item-detail-shared";

// Everything ItemDetailBody needs besides `onClose` - one place owning this
// wiring so the standalone /tracked/[id] page and the drawer render
// identically instead of each re-destructuring the same ~15 callbacks from
// useAppState().
export type ItemDetailProps = {
  item: import("./domain").Item;
  onLog: () => void;
  onExtend: () => void;
  onAddStock: (quantity?: number, price?: number) => void;
  // Edits reject on failure; callers report them through lib/save.ts.
  onAdjustStockCount: (count: number) => Promise<void>;
  onEdit: (input: EditPayload) => Promise<void>;
  onEditHistoryEvent: (
    eventId: string,
    input: { occurredAt: string; price?: number; notes?: string },
  ) => Promise<void>;
  onRemoveHistoryEvent: (eventId: string) => void;
  onRemoveHistoryEvents: (eventIds: string[]) => void;
  onDelete: () => void;
  onFollow: (source: { seriesId: string } | ShopSource) => void;
  onUnfollow: (ruleId: string) => void;
  onAddCharges: (transactionIds: string[]) => void;
  onSetIcon: (selection: IconSelection) => Promise<void>;
  onSetPinned: (pinned: boolean) => void;
  // Lifecycle changes reject on failure; callers report them through lib/save.ts.
  onCancelSubscription: (input: { cancelledOn: string; paidUntil: string; notes?: string }) => Promise<void>;
  onUndoCancelSubscription: () => Promise<void>;
  onResubscribe: (on: string) => Promise<void>;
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
    followAtBank,
    unfollowAtBank,
    addCharges,
    extendInterval,
    addStock,
    adjustStockCount,
    setLogModalItemId,
    setIcon,
    setPinned,
    cancelSubscription,
    undoCancelSubscription,
    resubscribe,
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
    onFollow: (source) => followAtBank(item.id, source),
    onUnfollow: (ruleId) => unfollowAtBank(item.id, ruleId),
    onAddCharges: (transactionIds) => addCharges(item.id, transactionIds),
    onSetIcon: (selection) => setIcon(item.id, selection),
    onSetPinned: (pinned) => setPinned(item.id, pinned),
    onCancelSubscription: (input) => cancelSubscription(item.id, input),
    onUndoCancelSubscription: () => undoCancelSubscription(item.id),
    onResubscribe: (on) => resubscribe(item.id, on),
  };
}
