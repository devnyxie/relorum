import { apiRequest } from "./api-config";

// The other side of a refund: for a purchase, money that came in; for
// money in, a purchase.
export interface RefundPayment {
  id: string;
  // logged: cash entered as this refund, deleted when it's undone.
  // untracked: paid back in money no account here holds; it has no name.
  kind: "payment" | "logged" | "untracked";
  name: string;
  date: string; // ISO yyyy-mm-dd
  currency: string;
  // What the link covers; for one not linked yet, what's left of it.
  amount: string;
}

export interface Refunds {
  links: RefundPayment[];
  // What the links don't cover.
  left: string;
  // The likeliest payment to link next, when one looks right.
  suggestion: RefundPayment | null;
}

export function getRefunds(transactionId: string): Promise<Refunds> {
  return apiRequest(`/transactions/${transactionId}/refunds`);
}

// Payments it could be linked to, likeliest first.
export function getRefundCandidates(transactionId: string, query: string): Promise<RefundPayment[]> {
  return apiRequest(`/transactions/${transactionId}/refund-candidates?q=${encodeURIComponent(query)}`);
}

// Links the two for as much as both have left.
export function linkRefund(transactionId: string, otherId: string): Promise<void> {
  return apiRequest(`/transactions/${transactionId}/refunds/${otherId}`, { method: "PUT" });
}

export function unlinkRefund(transactionId: string, otherId: string): Promise<void> {
  return apiRequest(`/transactions/${transactionId}/refunds/${otherId}`, { method: "DELETE" });
}

export interface CashRefundInput {
  // The manual account it went into; null when no account here holds it.
  account_id: string | null;
  amount: number;
  date: string; // ISO yyyy-mm-dd
}

export function refundInCash(purchaseId: string, input: CashRefundInput): Promise<void> {
  return apiRequest(`/transactions/${purchaseId}/cash-refunds`, { method: "POST", body: JSON.stringify(input) });
}
