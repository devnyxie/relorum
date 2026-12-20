import { apiRequest } from "./api-config";
import type { ExpenseTransaction, TransactionEdit } from "./bank-api";

// Relabelling a transaction together with its similar payments, and the
// rules that keep labelling the payee's new ones (server/labels).

export type LabelMatch = "one" | "amount" | "payee";

export interface SimilarOption {
  match: Exclude<LabelMatch, "one">;
  // The other payments it takes; `hand` of them were labelled by hand and
  // are left alone unless picked one by one.
  count: number;
  hand: number;
  from: string;
  to: string;
  low: number;
  high: number;
  // "" when they're in more than one.
  currency: string;
}

export interface Similar {
  payee: string;
  options: SimilarOption[];
  default: LabelMatch | "";
  // An entry in an account kept by hand: matched by its name, past entries
  // only, as no rule labels new ones.
  by_name: boolean;
}

export interface SimilarPage {
  transactions: ExpenseTransaction[];
  has_more: boolean;
}

export interface LabelScope {
  match: LabelMatch;
  exclude: string[];
  overwrite: string[];
  future: boolean;
}

export interface RelabelResult {
  updated: number;
  batch_id: string | null;
}

const tx = (id: string) => `/bank/transactions/${encodeURIComponent(id)}`;

export const fetchSimilar = (id: string) => apiRequest<Similar>(`${tx(id)}/similar`);

export const fetchSimilarPage = (id: string, match: LabelMatch, offset: number) =>
  apiRequest<SimilarPage>(`${tx(id)}/similar/${match}?offset=${offset}`);

export const relabelTransaction = (id: string, edit: TransactionEdit, scope: LabelScope | null) =>
  apiRequest<RelabelResult>(tx(id), {
    method: "PATCH",
    body: JSON.stringify({ ...edit, scope }),
  });

export const undoRelabel = (batchId: string) =>
  apiRequest<void>(`/bank/label-batches/${encodeURIComponent(batchId)}/undo`, {
    method: "POST",
  });

// A row labelled by hand, in either half, is left alone unless picked.
export const labelledByHand = (t: Pick<ExpenseTransaction, "category_source" | "title_source">) =>
  t.category_source === "manual" || t.title_source === "manual";

// A rule that labels a payee's payments as they arrive.
export interface LabelRule {
  id: string;
  payee: string;
  // "" for every account.
  account: string;
  direction: "DBIT" | "CRDT";
  amount_min: number | null;
  amount_max: number | null;
  currency: string | null;
  category: string | null;
  title: string | null;
  // The payments it labels now.
  payments: number;
  created_at: string;
}

export const fetchLabelRules = () => apiRequest<LabelRule[]>("/bank/label-rules");

// null leaves that half of a payment's label to the categorizer.
export const updateLabelRule = (id: string, label: { category: string | null; title: string | null }) =>
  apiRequest<void>(`/bank/label-rules/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify(label) });

// Its payments go back to the bank's name and the usual category, or with
// keep hold the rule's label for good.
export const deleteLabelRule = (id: string, keep: boolean) =>
  apiRequest<void>(`/bank/label-rules/${encodeURIComponent(id)}?keep=${keep}`, { method: "DELETE" });

export const labelRulesHref = (id?: string) => `/settings/rules${id ? `?rule=${encodeURIComponent(id)}` : ""}`;
