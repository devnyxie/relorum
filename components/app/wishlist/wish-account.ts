import type { Account } from "@/lib/accounts-api";
import type { Wish } from "@/lib/wishes-api";
import { freeFor } from "./wish-holdings";

// The account money starts on: one in the wish's currency with the most
// free, else the one last used, else the first.
export function defaultAccount(wish: Wish, accounts: Account[]): Account | undefined {
  const usable = accounts.filter((a) => !a.excluded);
  const same = usable.filter((a) => a.currency === wish.currency).sort((a, b) => freeFor(b) - freeFor(a));
  const lastUsed = wish.contributions.at(-1)?.accountId;
  return same[0] ?? usable.find((a) => a.id === lastUsed) ?? usable[0];
}

// Today's rate from the wish's currency to the account's, through the
// primary one; null when either is unrated.
export function wishToAccountRate(wish: Wish, account: Account): number | null {
  if (account.currency === wish.currency) return 1;
  return wish.primaryRate != null && account.primaryRate ? wish.primaryRate / account.primaryRate : null;
}
