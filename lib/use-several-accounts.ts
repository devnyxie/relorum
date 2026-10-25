import { useAppState } from "./app-state";

// Whether naming an account says anything: the user has more than one.
export function useSeveralAccounts(): boolean {
  const { bankConnections } = useAppState();
  return bankConnections.reduce((n, c) => n + c.accounts.length, 0) > 1;
}
