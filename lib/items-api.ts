import { CADENCE_PRESETS } from "./interval";
import type { Item, ItemType, PlanningVisibility } from "./domain";
import { toIconPatchBody, type IconSelection } from "./icon-selection";
import { apiRequest, apiUrl } from "./api-config";
import { photoApi } from "./photos";

const request = apiRequest;

export function getItems(): Promise<Item[]> {
  return request("/items");
}

// Recurrence is genuinely different per type (see components/app/
// add-item-modal.tsx): consumable/durable take a min/max day "stock range"
// estimate - recalibrated over time from logged history, see
// server/items.go's recomputeStockStats - while subscription/obligation
// take an explicit intervalDays already converted from whatever cadence
// preset UI the user picked (weekly/monthly/yearly/custom).
type CreateItemBase = {
  name: string;
  page?: string;
  anchorDate: string;
  price?: number;
  // Prices a manual item; one from the bank takes its charges' currency.
  currency?: string;
  planningVisibility?: PlanningVisibility;
  // Started from the bank: dates and price then come from its charges.
  bank?: BankSource;
  // Known up front: a loan's last payment, a fixed term.
  ending?: EndingInput;
};

export type CreateItemDraft = CreateItemBase &
  (
    | { type: "consumable" | "durable"; intervalMinDays: number; intervalMaxDays: number }
    // intervalSet: chosen, so an item from the bank keeps it over what its charges measure.
    | { type: "subscription" | "obligation"; intervalDays: number; intervalSet?: boolean }
  );

export function createItem(draft: CreateItemDraft): Promise<Item> {
  return request("/items", { method: "POST", body: JSON.stringify(draft) });
}

// Replaces the item's tags. newTags are names that may not exist yet: the
// server reuses a same-named tag (any case) or creates it.
export function setItemTags(itemId: string, input: { tagIds: string[]; newTags?: string[] }): Promise<Item> {
  return request(`/items/${itemId}/tags`, { method: "PUT", body: JSON.stringify(input) });
}

export function logItemEvent(
  itemId: string,
  input: { occurredAt?: string; price?: number; notes?: string },
): Promise<Item> {
  return request(`/items/${itemId}/log`, { method: "POST", body: JSON.stringify(input) });
}

// What the user says about an item's end (see server/items/ending.go).
// cancelledOn only for a subscription, paidOff only for a bill.
export type EndingInput = { endsOn: string; resumesOn?: string; cancelledOn?: string; paidOff?: boolean; notes?: string };

export function endItem(itemId: string, input: EndingInput): Promise<Item> {
  return request(`/items/${itemId}/ending`, { method: "POST", body: JSON.stringify(input) });
}

// Changes the end still ahead or in effect.
export function changeItemEnding(itemId: string, input: EndingInput): Promise<Item> {
  return request(`/items/${itemId}/ending`, { method: "PUT", body: JSON.stringify(input) });
}

// Takes off an end set by mistake, as if it never was.
export function removeItemEnding(itemId: string): Promise<Item> {
  return request(`/items/${itemId}/ending`, { method: "DELETE" });
}

export function resumeItem(itemId: string, on: string): Promise<Item> {
  return request(`/items/${itemId}/resume`, { method: "POST", body: JSON.stringify({ on }) });
}

export function updateItem(
  itemId: string,
  input: {
    name: string;
    page?: string;
    // When it's first due, while nothing is paid yet.
    anchorDate?: string;
    intervalDays?: number;
    intervalMinDays?: number;
    intervalMaxDays?: number;
    price?: number;
    currency?: string;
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

// Deletes in one transaction; returns the ids actually deleted.
export async function bulkDeleteItems(itemIds: string[]): Promise<string[]> {
  const { deleted } = await request<{ deleted: string[] }>("/items/bulk-delete", {
    method: "POST",
    body: JSON.stringify({ ids: itemIds }),
  });
  return deleted;
}

export async function markItemViewed(itemId: string): Promise<void> {
  await request(`/items/${itemId}/view`, { method: "POST" });
}

export function setItemPinned(itemId: string, pinned: boolean): Promise<Item> {
  return request(`/items/${itemId}/pin`, { method: "PUT", body: JSON.stringify({ pinned }) });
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

export const itemPhotos = photoApi<Item>((id) => `/items/${id}`);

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

// Where the bank says money went, as offered for adding an item: a place
// that charges bills, a shop, or a rare buy. See server/payments/places.go.
export type Charge = { date: string; amount: number };

// A payee at about one price, named and priced by its latest charge.
export interface BankPayment {
  seriesId: string;
  name: string;
  amount: number;
  // null until its charges show one.
  avgIntervalDays: number | null;
  chargeCount: number;
  lastSeen: string;
  suggestedType: ItemType;
  // Its price varies too much to follow by amount: new charges ask.
  checksEach: boolean;
  charges: Charge[];
}

// A payment on a steady rhythm.
export interface BankBill extends BankPayment {
  avgIntervalDays: number;
  // The item already following this bill; null when it's free.
  item: ItemRef | null;
  // The item already following amounts too close to this one to follow both.
  blockedBy: ItemRef | null;
  // The item its charges were put on by hand, when nothing follows it yet.
  chargesOn: ItemRef | null;
}

export interface ItemRef {
  id: string;
  name: string;
}

export interface BankReceipt {
  transactionId: string;
  date: string;
  amount: number;
}

// Charges that came to the same cent and share an owner, newest first.
// item is the item already holding them; null when they're free.
export interface BankAmount {
  amount: number;
  item: ItemRef | null;
  charges: BankReceipt[];
}

export interface BankPayee {
  key: string;
  name: string;
  kind: "bills" | "shop" | "rare";
  // A known shop; else seriesId, one of its series on one account, stands
  // for the payee when following everything from it.
  merchantId?: string;
  seriesId?: string;
  // The account its charges came from; null on the every-account row of a
  // shop several accounts pay.
  account: BankPayeeAccount | null;
  currency: string;
  // Today's rate from currency to the primary currency; null when unrated.
  primaryRate: number | null;
  chargeCount: number;
  monthlySpend: number;
  lastSeen: string;
  suggestedType: ItemType;
  bills: BankBill[];
  // Repeats first, then single charges, newest first.
  amounts: BankAmount[];
  // What items already follow of it: nothing else can follow all of it, or
  // amounts that overlap.
  followed: FollowedPart[];
  // Every price it charges that an item can still follow.
  payments: BankPayment[];
  // The latest charges, oldest first.
  charges: Charge[];
}

// null amounts: any amount.
export interface FollowedPart {
  item: ItemRef;
  amountMin: number | null;
  amountMax: number | null;
}

export interface BankPayeeAccount {
  id: string;
  name: string;
  // The user's name for the bank, else the bank's own.
  bank: string;
}

export function getBankPayees(): Promise<BankPayee[]> {
  return request("/items/bank-payees");
}

// One payment series as a bill to start an item from - rejects with the
// reason when it can't be tracked.
export function getBankBillPick(seriesId: string): Promise<{ payee: BankPayee; bill: BankBill }> {
  return request(`/items/bank-payees/bills/${seriesId}`);
}

// What an item starts from, or takes on, at the bank: a bill, every charge
// from a shop (on one account, or every account without accountId), or
// specific charges.
// amountMin/Max: only payments between them, exactly.
type SetAmounts = { amountMin?: number; amountMax?: number };
export type ShopSource = { merchantId: string; accountId?: string } & SetAmounts;
// A bill: its payee at its usual amount, or everything from it (whole).
export type BillSource = { seriesId: string; whole?: boolean } & SetAmounts;
export type RuleSource = BillSource | ShopSource;
export type BankSource = RuleSource | { transactionIds: string[] };

// The item follows a payee from now on.
export function addItemRule(itemId: string, source: RuleSource): Promise<Item> {
  return request(`/items/${itemId}/rules`, { method: "POST", body: JSON.stringify(source) });
}

// Whether a charge the item asked about belongs to it.
export function answerItemQuestion(itemId: string, transactionId: string, belongs: boolean): Promise<Item> {
  return request(`/items/${itemId}/questions/${transactionId}`, { method: "POST", body: JSON.stringify({ belongs }) });
}

// The user's own amounts for a rule (both, taken exactly), or whether its
// payee's other amounts ask.
export type RuleEdit = { amountMin?: number; amountMax?: number; askOutside?: boolean };
export function updateItemRule(itemId: string, ruleId: string, edit: RuleEdit): Promise<Item> {
  return request(`/items/${itemId}/rules/${ruleId}`, { method: "PATCH", body: JSON.stringify(edit) });
}

// Stops following it; charges it already brought stay in the history.
export function removeItemRule(itemId: string, ruleId: string): Promise<Item> {
  return request(`/items/${itemId}/rules/${ruleId}`, { method: "DELETE" });
}

// Puts specific charges on the item; a charge another item owns moves here.
export function assignItemCharges(itemId: string, transactionIds: string[]): Promise<Item> {
  return request(`/items/${itemId}/charges`, { method: "POST", body: JSON.stringify({ transactionIds }) });
}

// Shared by the cadence/preset <select> in both add-item-modal.tsx (create)
// and detail-panel.tsx (edit) - a custom day count that doesn't match any
// preset.
export const CUSTOM_INTERVAL_VALUE = "custom";

// Interval presets for the add-item flow - kept here (not server-side) so
// the mapping lives in one place, next to the UI options that define it.
export const SUBSCRIPTION_CADENCES: { value: string; label: string; days: number }[] = CADENCE_PRESETS.map(
  ({ value, label, days }) => ({ value, label, days }),
);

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

