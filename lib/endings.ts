import { type Ending, type Item, type ItemType, TODAY, diffDays, fromISO, openEnding } from "./domain";

// How each kind of thing ends, in its own words. Relorum ends nothing at a
// provider or a shop; every word is about what the user did or will do.
export interface EndWords {
  // The heading action that opens the end dialog.
  action: string;
  title: (name: string) => string;
  // The one date the dialog asks for, and what it means.
  dateLabel: string;
  save: string;
  // What the item is once over, on its banner and in its history.
  ended: string;
  // Bringing it back.
  resume: string;
  resumed: string;
}

export const END_WORDS: Record<ItemType, EndWords> = {
  subscription: {
    action: "Cancel",
    title: (name) => `Cancel ${name}?`,
    dateLabel: "Paid until",
    save: "Cancel subscription",
    ended: "Cancelled",
    resume: "Resubscribe",
    resumed: "Resubscribed",
  },
  obligation: {
    action: "End",
    title: (name) => `When does ${name} end?`,
    dateLabel: "Last payment",
    save: "Save",
    ended: "Ended",
    resume: "Resume",
    resumed: "Resumed",
  },
  consumable: {
    action: "Stop buying",
    title: (name) => `Stop buying ${name}?`,
    dateLabel: "Buying until",
    save: "Stop buying",
    ended: "Stopped buying",
    resume: "Buy again",
    resumed: "Buying again",
  },
  durable: {
    action: "Won't replace",
    title: (name) => `Stop replacing ${name}?`,
    dateLabel: "From",
    save: "Won't replace",
    ended: "Not replacing",
    resume: "Replace again",
    resumed: "Replacing again",
  },
};

// The word for an item that's over: a bill that ran its course is paid off.
export function endedWord(type: ItemType, ending: Pick<Ending, "paidOff">): string {
  return ending.paidOff ? "Paid off" : END_WORDS[type].ended;
}

// An end that's still ahead of what the item's due: a loan with payments
// left, a course with a restock to come.
export function endAhead(item: Item): Ending | null {
  return item.lifecycle === "active" ? openEnding(item) : null;
}

// Payments from next to the last one on lastOn, both counted. A payment
// up to a quarter cycle after lastOn is still the last one, as the server
// has it (ending_last_due): payments drift off the contract's dates.
export function paymentsBetween(next: string, lastOn: string, intervalDays: number): number | null {
  if (intervalDays <= 0) return null;
  const span = diffDays(fromISO(lastOn), fromISO(next)) + Math.floor(intervalDays / 4);
  return span < 0 ? null : Math.floor(span / intervalDays) + 1;
}

// Payments still to make on a bill with its last one set, the next included.
export function paymentsLeft(item: Item): number | null {
  const ending = endAhead(item);
  if (!ending || !item.predictedNext || item.type !== "obligation") return null;
  return paymentsBetween(item.predictedNext, ending.endsOn, item.avgIntervalDays);
}

// The last payment after a number of them, the next included - what a loan
// contract usually says instead of a date.
export function lastPaymentAfter(next: string, intervalDays: number, payments: number): Date {
  const d = fromISO(next);
  // Whole months stay on their day of the month.
  const months = Math.round(intervalDays / 30.44);
  if (months >= 1 && Math.abs(intervalDays - months * 30.44) < 3) {
    return new Date(d.getFullYear(), d.getMonth() + months * (payments - 1), d.getDate());
  }
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + intervalDays * (payments - 1));
}

export function isPast(iso: string): boolean {
  return diffDays(fromISO(iso), TODAY) < 0;
}
