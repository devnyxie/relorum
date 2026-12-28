// What cash handed back does to a manual account's balance. One stated on a
// later day already holds it, so the balance stays (server/balance covers).
export function cashAfterRefund(
  balance: number,
  amount: number,
  date: string,
  lastStated: string | null,
): { counted: boolean; before: number; after: number } {
  const counted = lastStated !== null && date < lastStated;
  return { counted, before: balance, after: counted ? balance : balance + amount };
}
