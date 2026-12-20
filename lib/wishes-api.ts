import { apiRequest, apiUrl } from "./api-config";

const request = apiRequest;

const jsonInit = (method: string, body?: unknown): RequestInit => ({
  method,
  body: body === undefined ? undefined : JSON.stringify(body),
});

export type WishPriority = "high" | "normal" | "low";

export const PRIORITY_LABEL: Record<WishPriority, string> = { high: "High", normal: "Normal", low: "Low" };

// How far ahead a save-by date can be picked.
export const SAVE_BY_YEARS_AHEAD = 30;

// In the wish's currency.
export interface WishPrice {
  amount: string;
  recordedOn: string;
}

// Money set aside on (or, as an adjustment, taken back from) an account,
// in that account's currency. A deposit is never negative; an adjustment
// (setWishHoldings) can be.
export interface WishContribution {
  id: string;
  accountId: string;
  amount: string;
  occurredAt: string;
  source: "manual" | "scheduled" | "adjustment";
}

// What one account holds for a wish: amount in the account's currency,
// inWishCurrency at today's rate (null when no rate covers it).
export interface WishHolding {
  accountId: string;
  amount: string;
  inWishCurrency: string | null;
}

export interface WishSchedule {
  // The account each auto-save sets money aside on; amount is in its currency.
  accountId: string;
  // For "auto" this is the server's live pace, never computed here. Absent
  // only when "auto" has nothing to work from (no price or save-by date).
  amount?: string;
  mode: "fixed" | "auto";
  dayOfMonth: number;
  active: boolean;
}

export interface WishNextContribution {
  date: string;
  accountId: string;
  amount: string;
}

// The transaction a bought wish was paid with.
export interface WishPurchase {
  id: string;
  name: string;
  amount: string;
  currency: string;
  date: string;
}

export interface WishOutcome {
  kind: "bought" | "dropped";
  decidedOn: string;
  purchase?: WishPurchase;
  // The durable item tracking it since it was bought.
  itemId?: string;
}

// A wish's picture, measured on upload (server/images/photo.go). Plain is a
// product on a light, even background: mounted on its tint, not cropped.
export interface WishPhoto {
  width: number;
  height: number;
  tint: string;
  plain: boolean;
  version: string;
}

// Something the user wants (server/wishes). Money set aside for it makes it
// "saving"; an outcome (bought or let go) makes it "done". Progress is the
// live sum of contributions; the pace is recomputed on every fetch.
export interface Wish {
  id: string;
  name: string;
  notes?: string;
  url?: string;
  priority: WishPriority;
  iconKey?: string;
  customIconId?: string;
  photo?: WishPhoto;
  // Cooling-off: wait until this day before buying.
  decideAfter?: string;
  createdAt: string;
  // Prices, progress and pace are in currency; primaryRate converts them to
  // the primary currency at today's rate, null when unrated.
  currency: string;
  primaryRate: number | null;
  // Oldest first; the last is the current price.
  prices: WishPrice[];
  // When to have saved its price by.
  targetDate?: string;
  progress: string;
  suggestedMonthlyPace?: string;
  schedule?: WishSchedule;
  nextContribution?: WishNextContribution;
  // Largest first.
  holdings: WishHolding[];
  contributions: WishContribution[];
  outcome?: WishOutcome;
}

export type WishStage = "wanted" | "saving" | "done";

export function stageOf(wish: Wish): WishStage {
  if (wish.outcome) return "done";
  return parseFloat(wish.progress) > 0 || wish.schedule?.active ? "saving" : "wanted";
}

export function currentPrice(wish: Wish): number | null {
  const last = wish.prices.at(-1);
  return last ? parseFloat(last.amount) : null;
}

export interface WishIconInput {
  iconKey?: string;
  customIconId?: string;
}

export interface WishFields extends WishIconInput {
  name: string;
  notes?: string;
  url?: string;
  priority: WishPriority;
  decideAfter?: string;
  targetDate?: string;
  // Omitted on update keeps it; a new one converts the prices at today's rate.
  currency?: string;
}

// The fields as they are, for a full-replace update with some overridden.
export function wishFields(wish: Wish): WishFields {
  const { name, notes, url, priority, iconKey, customIconId, decideAfter, targetDate } = wish;
  return { name, notes, url, priority, iconKey, customIconId, decideAfter, targetDate };
}

export function getWishes(): Promise<Wish[]> {
  return request("/users/me/wishes");
}

export function createWish(input: WishFields & { currency: string; price?: number }): Promise<Wish> {
  return request("/users/me/wishes", jsonInit("POST", input));
}

export function updateWish(id: string, input: WishFields): Promise<Wish> {
  return request(`/users/me/wishes/${id}`, jsonInit("PATCH", input));
}

export function deleteWish(id: string): Promise<void> {
  return request(`/users/me/wishes/${id}`, { method: "DELETE" });
}

// Today's price in the wish's currency; another the same day corrects it.
export function setWishPrice(id: string, amount: number): Promise<Wish> {
  return request(`/users/me/wishes/${id}/prices`, jsonInit("POST", { amount }));
}

// Setting aside more than an account has free comes back as a confirmation
// naming those accounts instead of committing; retry with force once the
// user has seen it (server/wishes/money.go's setAside).
export interface NeedsConfirmation {
  needsConfirmation: true;
  accounts: { accountId: string; free: string; currency: string }[];
}

// An amount set aside on an account: in the account's currency (amount),
// or in the wish's (wishAmount), which the server converts at today's rate.
export type AccountAmount = { accountId: string } & ({ amount: number } | { wishAmount: number });

export function contributeWish(id: string, input: AccountAmount, force = false): Promise<Wish | NeedsConfirmation> {
  return request(`/users/me/wishes/${id}/contribute`, jsonInit("POST", { ...input, force }));
}

// Sets what the wish holds on each named account (0 releases it); accounts
// not named keep theirs. Each change is recorded as an adjustment.
export function setWishHoldings(id: string, holdings: AccountAmount[], force = false): Promise<Wish | NeedsConfirmation> {
  return request(`/users/me/wishes/${id}/holdings`, jsonInit("PUT", { holdings, force }));
}

// `amount`, in the account's currency, is required for "fixed" and omitted
// for "auto", whose amount the server works out.
export type ScheduleInput = { accountId: string; mode: "fixed" | "auto"; amount?: number; dayOfMonth: number; active: boolean };

export function setWishSchedule(id: string, input: ScheduleInput): Promise<Wish> {
  return request(`/users/me/wishes/${id}/schedule`, jsonInit("PUT", input));
}

// Turns auto-save off without forgetting which month it already saved for.
export function pauseWishSchedule(id: string): Promise<Wish> {
  return request(`/users/me/wishes/${id}/schedule/pause`, { method: "POST" });
}

// Either way what was set aside stops counting; the purchase, when given, dates it.
export function decideWish(id: string, input: { kind: "bought"; transactionId?: string } | { kind: "dropped" }): Promise<Wish> {
  return request(`/users/me/wishes/${id}/outcome`, jsonInit("POST", input));
}

// Back on the wishlist as wanted: what was set aside was spent or freed
// when it was decided, so nothing is held again and auto-save stays off.
export function reopenWish(id: string): Promise<Wish> {
  return request(`/users/me/wishes/${id}/outcome`, { method: "DELETE" });
}

// Right after a decision only: takes it back, money and auto-save included.
export function undoWishDecision(id: string): Promise<Wish> {
  return request(`/users/me/wishes/${id}/outcome/undo`, { method: "POST" });
}

// Back to wanted: what it holds is freed and auto-save pauses.
export function stopSavingWish(id: string): Promise<Wish> {
  return request(`/users/me/wishes/${id}/saving`, { method: "DELETE" });
}

// A bought wish becomes a durable item replaced about every lifespanDays.
export function trackWish(id: string, lifespanDays: number): Promise<Wish> {
  return request(`/users/me/wishes/${id}/item`, jsonInit("POST", { lifespanDays }));
}

export function setWishPhoto(id: string, file: Blob): Promise<Wish> {
  const form = new FormData();
  form.append("file", file);
  return request(`/users/me/wishes/${id}/photo`, { method: "PUT", body: form });
}

export function deleteWishPhoto(id: string): Promise<Wish> {
  return request(`/users/me/wishes/${id}/photo`, { method: "DELETE" });
}

// Small for rows and the gallery, full for the sheet.
export function wishPhotoUrl(id: string, photo: WishPhoto, size: "small" | "full"): string {
  return apiUrl(`/users/me/wishes/${id}/photo/${size}?v=${photo.version}`);
}
