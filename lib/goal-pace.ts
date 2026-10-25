import { formatPrice } from "@/lib/domain";
import type { Account } from "@/lib/accounts-api";
import type { Goal } from "@/lib/goals-api";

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

// One sentence about how the goal is being funded, shared by the goal row and
// the goal sheet so they never show two different monthly amounts side by side
// (an auto-save amount and the pace needed for the target date). The
// auto-save is in its account's currency, the pace in the goal's.
export function goalPaceCaption(goal: Goal, accounts: Account[]): string | null {
  if (goal.completed) return null;
  const currency = goal.currency;
  const pace = goal.suggestedMonthlyPace ? parseFloat(goal.suggestedMonthlyPace) : null;

  if (goal.nextContribution) {
    const account = accounts.find((a) => a.id === goal.nextContribution!.accountId);
    const accountCurrency = account?.currency ?? currency;
    const amount = parseFloat(goal.nextContribution.amount);
    const day = ordinal(new Date(goal.nextContribution.date).getDate());
    const saving = `${formatPrice(amount, accountCurrency)} auto-saves on the ${day}`;
    if (pace === null || goal.schedule?.mode === "auto") return saving;
    const inGoal = inGoalCurrency(amount, account, goal);
    if (inGoal === null) return saving;
    return inGoal >= pace
      ? `${saving}, on track for your date`
      : `${saving}, about ${formatPrice(pace, currency)} a month is needed for your date`;
  }
  if (pace !== null) {
    return `About ${formatPrice(pace, currency)} a month to hit your date`;
  }
  return null;
}

// An account amount in the goal's currency, through the primary one; null
// when either is unrated.
function inGoalCurrency(amount: number, account: Account | undefined, goal: Goal): number | null {
  if (!account || account.currency === goal.currency) return amount;
  return account.primaryRate != null && goal.primaryRate ? (amount * account.primaryRate) / goal.primaryRate : null;
}
