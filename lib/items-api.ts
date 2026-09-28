import type { Item, ItemType, PlanningVisibility } from "./domain";
import type { PaymentSeries } from "./bank-api";
import { toIconPatchBody, type IconSelection } from "./icon-selection";
import { apiUrl } from "./api-config";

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

// Recurrence is genuinely different per type (see components/app/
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
      page?: string;
      anchorDate: string;
      intervalMinDays: number;
      intervalMaxDays: number;
      price?: number;
      planningVisibility?: PlanningVisibility;
    }
  | {
      type: "subscription" | "obligation";
      name: string;
      category: string;
      page?: string;
      anchorDate: string;
      intervalDays: number;
      price: number;
      planningVisibility?: PlanningVisibility;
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
    page?: string;
    intervalDays?: number;
    intervalMinDays?: number;
    intervalMaxDays?: number;
    price?: number;
    planningVisibility?: PlanningVisibility;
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

// Sets/replaces/clears an item's icon override - see IconSelection, whose
// three constructors are the only way to produce a valid `selection`
// value here. See server/db/migrations/00021_item_icons.sql.
export function setItemIcon(itemId: string, selection: IconSelection): Promise<Item> {
  return request(`/items/${itemId}/icon`, {
    method: "PATCH",
    body: JSON.stringify(toIconPatchBody(selection)),
  });
}

export interface CustomIcon {
  id: string;
  width: number;
  height: number;
  createdAt: string;
}

// The user's uploaded icon library, for IconPickerModal's "Your icons"
// section - metadata only, see customIconUrl for the actual image.
export function listCustomIcons(): Promise<CustomIcon[]> {
  return request("/custom-icons");
}

export function customIconUrl(id: string): string {
  return apiUrl(`/custom-icons/${id}/image`);
}

// FormData works through request() unmodified - it never sets a
// Content-Type header itself, so the browser fills in the multipart
// boundary automatically, same as every other fetch(..., {body: FormData}) call.
export function uploadCustomIcon(file: File): Promise<CustomIcon> {
  const form = new FormData();
  form.append("file", file);
  return request("/custom-icons", { method: "POST", body: form });
}

export async function deleteCustomIcon(id: string): Promise<void> {
  await request(`/custom-icons/${id}`, { method: "DELETE" });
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

// Decides what a candidate list shows *by default* (before the user types a
// search query) - shared by detail-panel.tsx's post-hoc "link a payment"
// picker and add-item-series-picker.tsx's inline creation-time search. A
// subscription/obligation/durable wants a real recurring cadence
// (payment_series only reaches a non-'pending' status once it clears that
// bar server-side). A consumable's whole point is a fixed-price repurchase
// habit - a vending machine hitting the same price every few days is exactly
// the case worth surfacing there, not noise to filter out - so it's allowed
// through at 'pending' too once occurrenceCount clears 3. Any explicit
// search bypasses this bar entirely (a search is user intent, don't filter
// it further) - both call sites apply that themselves.
export function passesLinkQualityBar(s: PaymentSeries, itemType: ItemType): boolean {
  if (s.status !== "pending") return true;
  return itemType === "consumable" && s.occurrenceCount >= 3;
}

// Creates a new item pre-linked to a payment_series in one step (the
// proactive-suggestion "Track as item" action). category here is the
// item's own small taxonomy (see CATEGORIES in lib/domain.ts), unrelated
// to the Expense-page category - use categorizePaymentSeries
// (lib/bank-api.ts) separately for that.
// Shared by every "create/track a new item as..." call site (series,
// category/merchant/keyword binding) - they all name the same three basics
// plus the optional planning-visibility override, so this is declared once
// instead of repeated as an inline shape at each call site.
export type NewItemBasics = {
  itemName: string;
  itemType: ItemType;
  category: string;
  planningVisibility?: PlanningVisibility;
};

export function trackPaymentSeries(seriesId: string, input: NewItemBasics): Promise<Item> {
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

// A binding is the category/merchant/keyword sibling of trackPaymentSeries'
// single-series link - see server/db/migrations/00012_item_bindings.sql.
// The three kinds carry different identifying values (a category name, a
// merchants.id, or a free-text keyword), hence the union rather than one
// shape with optional fields for all three.
export type ItemBinding =
  | { kind: "category"; category: string }
  | { kind: "merchant"; merchantId: string }
  | { kind: "keyword"; keyword: string };

// Creates a new item bound to a whole category/merchant/keyword pattern in
// one step - the binding sibling of trackPaymentSeries.
export function createItemFromBinding(binding: ItemBinding, input: NewItemBasics): Promise<Item> {
  return request("/items/from-binding", {
    method: "POST",
    body: JSON.stringify({
      ...binding,
      itemName: input.itemName,
      itemType: input.itemType,
      itemCategory: input.category,
      planningVisibility: input.planningVisibility,
    }),
  });
}

// Binds an *existing* item to a whole category/merchant/keyword pattern -
// the binding counterpart to linkItemSeries.
export function linkItemBinding(itemId: string, binding: ItemBinding): Promise<Item> {
  return request(`/items/${itemId}/binding`, { method: "POST", body: JSON.stringify(binding) });
}

export type BindingPreviewSample = { displayName: string; amount: number; date?: string };
export type BindingPreview = { occurrenceCount: number; amountMean: number; samples: BindingPreviewSample[] };

// Live match count/sample for a binding before committing to creating an
// item from it - the main safety net for a keyword binding, where a typo'd
// or too-broad pattern is easy to write and otherwise only discovered
// after the fact.
export function previewItemBinding(binding: ItemBinding): Promise<BindingPreview> {
  const params = new URLSearchParams({ kind: binding.kind });
  if (binding.kind === "category") params.set("category", binding.category);
  if (binding.kind === "merchant") params.set("merchantId", binding.merchantId);
  if (binding.kind === "keyword") params.set("keyword", binding.keyword);
  return request(`/items/binding-preview?${params.toString()}`);
}

// Detaches the item's category/merchant/keyword binding and reverts it to
// manual logging - the binding counterpart to unlinkItemSeries.
export function unbindItem(itemId: string): Promise<Item> {
  return request(`/items/${itemId}/binding`, { method: "DELETE" });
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

// Cadence options per type - consumable/durable are excluded, they use a
// stored min/max day range instead (server/items.go rejects intervalDays
// for both, see updateItem). Shared by the add-item flow and every
// cadence editor on the item detail page, so the type-to-options mapping
// lives in exactly one place.
export function cadenceOptionsFor(type: ItemType) {
  if (type === "obligation") return OBLIGATION_CADENCES;
  return SUBSCRIPTION_CADENCES;
}

export type ItemTypeOption = { value: ItemType; label: string };

export const ITEM_TYPE_OPTIONS: ItemTypeOption[] = [
  { value: "consumable", label: "Consumable" },
  { value: "subscription", label: "Subscription" },
  { value: "durable", label: "Durable" },
  { value: "obligation", label: "Obligation" },
];
