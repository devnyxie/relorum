import { formatPrice, type ItemRule } from "./domain";
import { formatInterval } from "./interval";

// "every 39 days", "every month"
export const every = (days: number) => formatInterval(Math.max(1, Math.round(days))).toLowerCase();

// "1 charge", "6 charges"
export const times = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

// The slack the server keeps around a learned amount (items/rules.go).
const SLACK = 0.05;

// Steady enough that following it means "at this amount"; a looser one is
// followed by confirming each charge (items/rules.go steadySpread).
export function steadyAmounts(amounts: number[]): boolean {
  if (amounts.length === 0) return true;
  const mean = amounts.reduce((a, b) => a + b, 0) / amounts.length;
  return mean > 0 && (Math.max(...amounts) - Math.min(...amounts)) / mean <= 0.2;
}

// A rule like a shop's: every charge from the payee, no questions.
export const takesEverything = (rule: ItemRule) => rule.amountMin == null && !rule.checkEach;

// The amounts a rule was taught or given, without its slack.
export function ruleBounds(rule: ItemRule): { lo: number; hi: number } | null {
  if (rule.amountMin == null || rule.amountMax == null) return null;
  const slack = rule.learned ? SLACK : 0;
  return {
    lo: Math.round((rule.amountMin / (1 - slack)) * 100) / 100,
    hi: Math.round((rule.amountMax / (1 + slack)) * 100) / 100,
  };
}

// The same, for reading: "zł 30.00", "zł 89.99 – zł 99.99".
export function ruleAmount(rule: ItemRule): string | null {
  const bounds = ruleBounds(rule);
  if (!bounds) return null;
  const { lo, hi } = bounds;
  const price = (v: number) => (rule.currency ? formatPrice(v, rule.currency) : v.toFixed(2));
  return hi - lo < 0.01 ? price(lo) : `${price(lo)} – ${price(hi)}`;
}

// A followed payee: "Play · zł 30.00", "Everything from Biedronka", "PayPro".
export function ruleLabel(rule: ItemRule): string {
  if (takesEverything(rule)) return `Everything from ${rule.payee}`;
  const amount = ruleAmount(rule);
  return amount ? `${rule.payee} · ${amount}` : rule.payee;
}

// How it links, in a few words.
export function ruleDetail(rule: ItemRule): string {
  if (takesEverything(rule)) return "Every charge, from now on";
  if (rule.checkEach) return rule.settled ? "Links on its own; unusual amounts ask" : "You confirm each charge, for now";
  if (!rule.learned) return rule.askOutside ? "Amounts you set; others ask" : "Only the amounts you set";
  return rule.askOutside ? "At this amount; a new price asks" : "Only at this amount";
}
