import { apiRequest } from "./api-config";
import { paletteVar, type PaletteColor } from "./palette";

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
  // Its own colour wherever it shows; the user can change it.
  color: PaletteColor;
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

export function accountColor(accountId: string, all: Account[]): string {
  const account = all.find((a) => a.id === accountId);
  return account ? paletteVar(account.color) : "var(--muted-foreground)";
}

export function setAccountColor(id: string, color: PaletteColor): Promise<Account[]> {
  return apiRequest(`/users/me/accounts/${id}/color`, jsonInit("PUT", { color }));
}

// A manual account's balance as stated on a day; newest first.
export interface BalanceEntry {
  date: string;
  amount: string;
}

export function getAccountBalances(id: string): Promise<BalanceEntry[]> {
  return apiRequest(`/users/me/accounts/${id}/balances`);
}

// A manual account's balance at the end of each day it was stated or a
// transaction was logged; oldest first.
export interface HistoryPoint {
  date: string;
  balance: string;
}

export function getAccountHistory(id: string): Promise<HistoryPoint[]> {
  return apiRequest(`/users/me/accounts/${id}/history`);
}

// A transaction logged by hand on a manual account.
export interface LoggedTransactionInput {
  account_id: string;
  direction: "out" | "in";
  amount: number;
  date: string;
  title: string;
  category: string | null;
  note: string;
}

export function logTransaction(input: LoggedTransactionInput): Promise<{ id: string }> {
  return apiRequest("/transactions", jsonInit("POST", input));
}

export function editLoggedTransaction(id: string, input: LoggedTransactionInput): Promise<void> {
  return apiRequest(`/transactions/${id}`, jsonInit("PUT", input));
}

export function deleteLoggedTransaction(id: string): Promise<void> {
  return apiRequest(`/transactions/${id}`, { method: "DELETE" });
}

export const MAX_TRANSACTION_NOTE_LENGTH = 1000;

// The user's note on any of their transactions; "" removes it.
export function setTransactionNote(id: string, note: string): Promise<void> {
  return apiRequest(`/transactions/${id}/note`, jsonInit("PUT", { note }));
}
