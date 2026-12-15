import { Ban, CalendarCheck2, CircleX, RotateCcw, type LucideIcon } from "lucide-react";
import type { ItemType } from "@/lib/domain";

// One icon per action meaning, wherever the action appears. A subscription
// is cancelled, a bill runs to its last payment, and things you buy or
// replace are stopped.
export const END_ICON: Record<ItemType, LucideIcon> = {
  subscription: CircleX,
  obligation: CalendarCheck2,
  consumable: Ban,
  durable: Ban,
};

export const RESUME_ICON = RotateCcw;

export function EndIcon({ type }: { type: ItemType }) {
  const Icon = END_ICON[type];
  return <Icon />;
}
