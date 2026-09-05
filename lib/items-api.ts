import type { Item, ItemType } from "./jinsei";
import type { PaymentSeries } from "./bank-api";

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

// Records real stock bought (restock) - logged for spend history and adds
// to the derived stockCount. See server/items.go's addStockPurchase.
export function addStockPurchase(
  itemId: string,
  input?: { occurredAt?: string; price?: number; notes?: string; quantity?: number },
): Promise<Item> {
  return request(`/items/${itemId}/backup`, {
    method: "POST",
    body: JSON.stringify(input ?? {}),
  });
}

// Sanity cap on real stock quantity - mirrors maxStockCount in
// server/items.go, enforced there too.
export const MAX_STOCK_COUNT = 50;

// Directly corrects stockCount (fix a miscount, remove a unit that
// broke/was given away) - logs a real (but recalibration-excluded)
// 'adjustment' event, never a real purchase. A real purchase should go
// through addStockPurchase instead. See server/items.go's
// adjustStockCount.
export function adjustStockCount(itemId: string, count: number): Promise<Item> {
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

// See docs/ideas/pattern-recognizer.md ("Item-linking picker rework").
// Returns the full linkable candidate set (every payment_series not
// already tracked or dismissed) - the caller applies its own type-aware
// quality bar (see detail-panel.tsx) rather than the server pre-filtering,
// so a search box can still surface a low-confidence/brand-new series on
// request. This is also what replaces the old free-text "Add custom
// pattern" fallback entirely: every synced transaction already has a real,
// amount-scoped series the moment it's synced, so there's never a case
// with nothing to search for.
export function getLinkablePaymentSeries(): Promise<PaymentSeries[]> {
  return request("/items/linkable-payments");
}

// Creates a new item pre-linked to a payment_series in one step (the
// proactive-suggestion "Track as item" action). category here is the
// item's own small taxonomy (see CATEGORIES in lib/jinsei.ts), unrelated
// to the Expense-page category - use categorizePaymentSeries
// (lib/bank-api.ts) separately for that.
export function trackPaymentSeries(
  seriesId: string,
  input: { itemName: string; itemType: ItemType; category: string },
): Promise<Item> {
  return request(`/payment-series/${seriesId}/track`, { method: "POST", body: JSON.stringify(input) });
}

// Links an *existing* item to a series - the "+" flow inside an
// already-open item's detail panel, as opposed to trackPaymentSeries'
// create-and-link-in-one-step flow from a suggestion card.
export function linkItemSeries(itemId: string, seriesId: string): Promise<Item> {
  return request(`/items/${itemId}/link-series`, { method: "POST", body: JSON.stringify({ seriesId }) });
}

// Detaches the item's linked series and reverts it to manual logging.
export function unlinkItemSeries(itemId: string): Promise<Item> {
  return request(`/items/${itemId}/link-series`, { method: "DELETE" });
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
