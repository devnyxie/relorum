import { apiRequest } from "./api-config";

const jsonInit = (method: string, body: unknown): RequestInit => ({ method, body: JSON.stringify(body) });

// Where the user keeps money: a connected bank's account, or a manual one
// (cash, a bank Relorum can't reach) whose balance they state themselves.
export interface Account {
  id: string;
  kind: "bank" | "manual";
  name: string;
  // The bank's name; null for a manual account.
  bank: string | null;
  // The account number's last four digits; null when the bank sent none.
  numberTail: string | null;
  currency: string;
  // Today's rate from currency to the primary one; null when unrated.
  primaryRate: number | null;
  // In currency; null until the bank reports one.
  balance: string | null;
  // What open goals set aside on it, in currency.
  setAside: string;
  // No exchange rate covers currency, so totals leave it out.
  excluded: boolean;
}

// Every mutation answers with the whole list.

export function getAccounts(): Promise<Account[]> {
  return apiRequest("/users/me/accounts");
}

export function createAccount(input: { name: string; currency: string; balance: number }): Promise<Account[]> {
  return apiRequest("/users/me/accounts", jsonInit("POST", input));
}

export function renameAccount(id: string, name: string): Promise<Account[]> {
  return apiRequest(`/users/me/accounts/${id}`, jsonInit("PATCH", { name }));
}

export function setAccountBalance(id: string, balance: number): Promise<Account[]> {
  return apiRequest(`/users/me/accounts/${id}/balance`, jsonInit("PUT", { balance }));
}

export function deleteAccount(id: string): Promise<Account[]> {
  return apiRequest(`/users/me/accounts/${id}`, { method: "DELETE" });
}

// How an account reads in a picker or list: a manual one by its name, a
// bank's by the bank - with its number's tail (or its name) only when that
// bank has several accounts. Banks often name an account after its holder,
// which tells nobody anything.
export function accountLabel(account: Account, all: Account[]): string {
  if (account.kind === "manual") return account.name;
  const bank = account.bank ?? "Bank";
  const siblings = all.filter((a) => a.kind === "bank" && a.bank === account.bank).length;
  if (siblings < 2) return bank;
  return account.numberTail ? `${bank} •••• ${account.numberTail}` : `${bank} · ${account.name || account.currency}`;
}

// One color per account, the same in every goal: by its place in the list
// (Banks & accounts order), from the Apple system palette.
const ACCOUNT_COLORS = ["var(--goals)", "var(--tag-cyan)", "var(--tag-purple)", "var(--tag-mint)", "var(--tag-pink)", "var(--tag-orange)"];

export function accountColor(accountId: string, all: Account[]): string {
  const i = all.findIndex((a) => a.id === accountId);
  return i < 0 ? "var(--muted-foreground)" : ACCOUNT_COLORS[i % ACCOUNT_COLORS.length];
}

// A manual account's balance as stated on a day; newest first.
export interface BalanceEntry {
  date: string;
  amount: string;
}

export function getAccountBalances(id: string): Promise<BalanceEntry[]> {
  return apiRequest(`/users/me/accounts/${id}/balances`);
}
