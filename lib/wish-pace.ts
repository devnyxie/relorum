import { formatPrice } from "@/lib/domain";
import type { Account } from "@/lib/accounts-api";
import type { Wish } from "@/lib/wishes-api";

export const DAY_OPTIONS = Array.from({ length: 28 }, (_, i) => i + 1);

export type ScheduleMode = "off" | "fixed" | "auto";

export function ordinal(day: number): string {
  if (day > 3 && day < 21) return `${day}th`;
  switch (day % 10) {
    case 1:
      return `${day}st`;
    case 2:
      return `${day}nd`;
    case 3:
      return `${day}rd`;
    default:
      return `${day}th`;
  }
}

// One sentence about how a wish is being saved for, so a row and its sheet
// never show two different monthly amounts side by side (an auto-save amount
// and the pace needed for the save-by date). The auto-save is in its
// account's currency, the pace in the wish's.
export function wishPaceCaption(wish: Wish, accounts: Account[]): string | null {
  if (wish.outcome) return null;
  const currency = wish.currency;
  const pace = wish.suggestedMonthlyPace ? parseFloat(wish.suggestedMonthlyPace) : null;

  if (wish.nextContribution) {
    const account = accounts.find((a) => a.id === wish.nextContribution!.accountId);
    const accountCurrency = account?.currency ?? currency;
    const amount = parseFloat(wish.nextContribution.amount);
    const day = ordinal(new Date(wish.nextContribution.date).getDate());
    const saving = `${formatPrice(amount, accountCurrency)} auto-saves on the ${day}`;
    if (pace === null || wish.schedule?.mode === "auto") return saving;
    const inWish = inWishCurrency(amount, account, wish);
    if (inWish === null) return saving;
    return inWish >= pace
      ? `${saving}, on track for your date`
      : `${saving}, about ${formatPrice(pace, currency)} a month is needed for your date`;
  }
  if (pace !== null) {
    return `About ${formatPrice(pace, currency)} a month to hit your date`;
  }
  return null;
}

// An account amount in the wish's currency, through the primary one; null
// when either is unrated.
function inWishCurrency(amount: number, account: Account | undefined, wish: Wish): number | null {
  if (!account || account.currency === wish.currency) return amount;
  return account.primaryRate != null && wish.primaryRate ? (amount * account.primaryRate) / wish.primaryRate : null;
}
