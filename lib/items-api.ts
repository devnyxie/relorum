import type { Item, ItemType } from "./jinsei";

const API_URL = process.env.NEXT_PUBLIC_API_URL;

function apiUrl(path: string): string {
  if (!API_URL) throw new Error("NEXT_PUBLIC_API_URL is not configured");
  return `${API_URL}${path}`;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(apiUrl(path), { credentials: "include", ...init });
  if (!res.ok) {
    const message = await res.json().catch(() => null);
    throw new Error(typeof message === "string" ? message : "request failed");
  }
  return res.json();
}

export function getItems(): Promise<Item[]> {
  return request("/items");
}

// Recurrence is genuinely different per type (see components/jinsei/
// add-item-modal.tsx): consumable/durable take a min/max day "stock range"
// estimate - recalibrated over time from logged history, see
// server/items.go's recomputeStockStats - while subscription/obligation
// take an explicit intervalDays already converted from whatever cadence
// preset UI the user picked (weekly/monthly/yearly/custom).
export type CreateItemDraft =
  | {
      type: "consumable" | "durable";
      name: string;
      category: string;
      notes?: string;
      anchorDate: string;
      intervalMinDays: number;
      intervalMaxDays: number;
      price?: number;
    }
  | {
      type: "subscription" | "obligation";
      name: string;
      category: string;
      notes?: string;
      anchorDate: string;
      intervalDays: number;
      price: number;
    };

export function createItem(draft: CreateItemDraft): Promise<Item> {
  return request("/items", { method: "POST", body: JSON.stringify(draft) });
}

export function logItemEvent(
  itemId: string,
  input: { occurredAt?: string; price?: number; notes?: string },
): Promise<Item> {
  return request(`/items/${itemId}/log`, { method: "POST", body: JSON.stringify(input) });
}

export function updateItem(
  itemId: string,
  input: {
    name: string;
    category: string;
    notes?: string;
    intervalDays?: number;
    intervalMinDays?: number;
    intervalMaxDays?: number;
    price?: number;
  },
): Promise<Item> {
  return request(`/items/${itemId}`, { method: "PATCH", body: JSON.stringify(input) });
}

// Widens a consumable/durable's stock range when the real thing outlasted
// the estimate ("used slower than expected") - a range correction, not a
// logged event, so it never appears in History. No body: nothing to
// configure per-call, see server/items.go's extendItemInterval.
export function extendItemInterval(itemId: string): Promise<Item> {
  return request(`/items/${itemId}/extend`, { method: "POST" });
}

// Records a spare bought before the current unit ran out (two-bin stock) -
// still logged for spend history, but never resets the gauge or feeds
// recalibration. See server/items.go's addBackupPurchase.
export function addBackupPurchase(
  itemId: string,
  input?: { occurredAt?: string; price?: number; notes?: string; quantity?: number },
): Promise<Item> {
  return request(`/items/${itemId}/backup`, {
    method: "POST",
    body: JSON.stringify(input ?? {}),
  });
}

// Sanity cap on two-bin/kanban spare stock - mirrors maxBackupCount in
// server/items.go, enforced there too.
export const MAX_BACKUP_COUNT = 10;

// Directly corrects backupCount (fix an over-click, remove a spare that
// broke/was given away) - bookkeeping only, never touches item_events or
// spend history. A real purchase should go through addBackupPurchase
// instead. See server/items.go's setBackupCount.
export function setBackupCount(itemId: string, count: number): Promise<Item> {
  return request(`/items/${itemId}/backup`, {
    method: "PATCH",
    body: JSON.stringify({ count }),
  });
}

// Fixes a mis-priced/mis-dated log after the fact, or removes one outright -
// only valid for non-bank-linked items (see detail-panel.tsx), since a
// bank-linked item's history is matched live from real transactions, not
// backed by an item_events row at all.
export function updateItemEvent(
  itemId: string,
  eventId: string,
  input: { occurredAt: string; price?: number; notes?: string },
): Promise<Item> {
  return request(`/items/${itemId}/history/${eventId}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

export function deleteItemEvent(itemId: string, eventId: string): Promise<Item> {
  return request(`/items/${itemId}/history/${eventId}`, { method: "DELETE" });
}

export async function deleteItem(itemId: string): Promise<void> {
  await request(`/items/${itemId}`, { method: "DELETE" });
}

export interface BankCounterparty {
  pattern: string;
  name: string;
  count: number;
}

export function getBankCounterparties(): Promise<BankCounterparty[]> {
  return request("/items/bank-counterparties");
}

export function addBankLink(
  itemId: string,
  input: { pattern: string; cleanName?: string },
): Promise<Item> {
  return request(`/items/${itemId}/bank-links`, { method: "POST", body: JSON.stringify(input) });
}

export function removeBankLink(itemId: string, linkId: string): Promise<Item> {
  return request(`/items/${itemId}/bank-links/${linkId}`, { method: "DELETE" });
}

// Shared by the cadence/preset <select> in both add-item-modal.tsx (create)
// and detail-panel.tsx (edit) - a custom day count that doesn't match any
// preset.
export const CUSTOM_INTERVAL_VALUE = "custom";

// Interval presets for the add-item flow - kept here (not server-side) so
// the mapping lives in one place, next to the UI options that define it.
export const SUBSCRIPTION_CADENCES: { value: string; label: string; days: number }[] = [
  { value: "weekly", label: "Weekly", days: 7 },
  { value: "monthly", label: "Monthly", days: 30 },
  { value: "yearly", label: "Yearly", days: 365 },
];

export const OBLIGATION_CADENCES = SUBSCRIPTION_CADENCES;

export type ItemTypeOption = { value: ItemType; label: string };

export const ITEM_TYPE_OPTIONS: ItemTypeOption[] = [
  { value: "consumable", label: "Consumable" },
  { value: "subscription", label: "Subscription" },
  { value: "durable", label: "Durable" },
  { value: "obligation", label: "Obligation" },
];
