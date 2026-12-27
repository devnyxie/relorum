import { type Item, type PlanningVisibility, isBankFed, isStockType } from "@/lib/domain";

// updateItem() is a full-replace PATCH (lib/items-api.ts), so every inline
// editor rebuilds the item's whole editable field set with only its own
// field overridden, through this one helper.
export type EditPayload = {
  name: string;
  page?: string;
  // When it's first due, while nothing is paid yet.
  anchorDate?: string;
  intervalDays?: number;
  intervalMinDays?: number;
  intervalMaxDays?: number;
  price?: number;
  // A manual item's; the price sent is in its current currency.
  currency?: string;
  planningVisibility?: PlanningVisibility;
};

export function buildEditPayload(item: Item, overrides: Partial<EditPayload>): EditPayload {
  const linked = isBankFed(item);
  const stockType = isStockType(item);
  const showCadence = !stockType && !linked;
  const showRange = stockType && !linked;
  return {
    name: overrides.name ?? item.name,
    page: "page" in overrides ? overrides.page : item.page,
    anchorDate: overrides.anchorDate,
    // A followed item's own rhythm is the bank's until it's changed here.
    intervalDays: showCadence ? (overrides.intervalDays ?? item.avgIntervalDays) : overrides.intervalDays,
    intervalMinDays: showRange ? (overrides.intervalMinDays ?? item.intervalMinDays ?? item.avgIntervalDays) : undefined,
    intervalMaxDays: showRange ? (overrides.intervalMaxDays ?? item.intervalMaxDays ?? item.avgIntervalDays) : undefined,
    price: linked ? undefined : (overrides.price ?? item.price),
    currency: linked ? undefined : (overrides.currency ?? item.currency),
    planningVisibility: overrides.planningVisibility ?? item.planningVisibility,
  };
}
