"use client";

import { useAppState } from "./app-state";
import type { IconSelection } from "./icon-selection";
import type { EndingInput, RuleEdit, RuleSource } from "./items-api";
import type { EditPayload } from "@/components/app/item-edit-payload";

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
  // Both resolve to whether it worked.
  onFollow: (source: RuleSource) => Promise<boolean>;
  onUnfollow: (ruleId: string) => void;
  // Reject on failure; the caller reports them.
  onAnswer: (transactionId: string, belongs: boolean) => Promise<void>;
  onUpdateRule: (ruleId: string, edit: RuleEdit) => Promise<void>;
  onAddCharges: (transactionIds: string[]) => Promise<boolean>;
  onSetIcon: (selection: IconSelection) => Promise<void>;
  onSetPhoto: (file: Blob) => Promise<void>;
  onRemovePhoto: () => Promise<void>;
  onSetPinned: (pinned: boolean) => void;
  // Lifecycle changes reject on failure; callers report them through lib/save.ts.
  onEnd: (input: EndingInput) => Promise<void>;
  onChangeEnding: (input: EndingInput) => Promise<void>;
  onRemoveEnding: () => Promise<void>;
  onResume: (on: string) => Promise<void>;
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
    answerQuestion,
    updateRule,
    addCharges,
    extendInterval,
    addStock,
    adjustStockCount,
    setLogModalItemId,
    setIcon,
    setItemPhoto,
    removeItemPhoto,
    setPinned,
    endItem,
    changeItemEnding,
    removeItemEnding,
    resumeItem,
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
    onAnswer: (transactionId, belongs) => answerQuestion(item.id, transactionId, belongs),
    onUpdateRule: (ruleId, edit) => updateRule(item.id, ruleId, edit),
    onAddCharges: (transactionIds) => addCharges(item.id, transactionIds),
    onSetIcon: (selection) => setIcon(item.id, selection),
    onSetPhoto: (file) => setItemPhoto(item.id, file),
    onRemovePhoto: () => removeItemPhoto(item.id),
    onSetPinned: (pinned) => setPinned(item.id, pinned),
    onEnd: (input) => endItem(item.id, input),
    onChangeEnding: (input) => changeItemEnding(item.id, input),
    onRemoveEnding: () => removeItemEnding(item.id),
    onResume: (on) => resumeItem(item.id, on),
  };
}
