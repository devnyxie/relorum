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
// add-item-modal.tsx): a consumable takes no interval input at all - it's
// learned from logged history - while the other three take an explicit
// intervalDays already converted from whatever cadence/preset UI the user
// picked (weekly/monthly/yearly/custom, or 1m/3m/6m/1y/2y/custom).
export type CreateItemDraft =
  | {
      type: "consumable";
      name: string;
      category: string;
      notes?: string;
      anchorDate: string;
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
    }
  | {
      type: "durable";
      name: string;
      category: string;
      notes?: string;
      anchorDate: string;
      intervalDays: number;
      price?: number;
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
  input: { name: string; category: string; notes?: string },
): Promise<Item> {
  return request(`/items/${itemId}`, { method: "PATCH", body: JSON.stringify(input) });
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

// Interval presets for the add-item flow - kept here (not server-side) so
// the mapping lives in one place, next to the UI options that define it.
export const SUBSCRIPTION_CADENCES: { value: string; label: string; days: number }[] = [
  { value: "weekly", label: "Weekly", days: 7 },
  { value: "monthly", label: "Monthly", days: 30 },
  { value: "yearly", label: "Yearly", days: 365 },
];

export const OBLIGATION_CADENCES = SUBSCRIPTION_CADENCES;

export const DURABLE_INTERVAL_PRESETS: { value: string; label: string; days: number }[] = [
  { value: "1m", label: "1 month", days: 30 },
  { value: "3m", label: "3 months", days: 90 },
  { value: "6m", label: "6 months", days: 180 },
  { value: "1y", label: "1 year", days: 365 },
  { value: "2y", label: "2 years", days: 730 },
];

export type ItemTypeOption = { value: ItemType; label: string };

export const ITEM_TYPE_OPTIONS: ItemTypeOption[] = [
  { value: "consumable", label: "Consumable" },
  { value: "subscription", label: "Subscription" },
  { value: "durable", label: "Durable" },
  { value: "obligation", label: "Obligation" },
];
