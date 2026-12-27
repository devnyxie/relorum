import { apiRequest } from "./api-config";

// What the user receives and when (server/income). Flexible projects to the
// next payday from it.

export type PaySchedule = "monthly" | "last_working_day" | "every_days" | "irregular";
export type WeekendRule = "stays" | "friday_before" | "monday_after";

export interface IncomeSource {
  id: string;
  name: string;
  schedule: PaySchedule;
  // monthly: 1-31, past a short month's end meaning its last day.
  day_of_month: number | null;
  // every_days: how often, from any one payday (anchor_date, YYYY-MM-DD).
  every_days: number | null;
  anchor_date: string | null;
  weekend_rule: WeekendRule;
  // The recurring payments that are this income.
  series_ids: string[];
}

export type IncomeSourceInput = Omit<IncomeSource, "id">;

// A recurring payment in, as an income's source.
export interface IncomePayment {
  series_id: string;
  payer: string;
  // Median of the last three.
  typical_amount: number;
  currency: string;
  last_paid: string;
  paid_count: number;
  // The income it already is, if any.
  income_id: string | null;
}

export interface ListedIncome extends IncomeSource {
  payments: IncomePayment[];
}

// A likely income found in past credits, pre-filled to confirm.
export interface IncomeSuggestion extends IncomeSource {
  // Who it comes from, as the bank names them; name is a plain default.
  payer: string;
  typical_amount: number;
  currency: string;
  last_paid: string;
  paid_count: number;
}

const BASE = "/users/me/income-sources";

export const getIncomeSources = () => apiRequest<ListedIncome[]>(BASE);
export const getIncomeSuggestions = () => apiRequest<IncomeSuggestion[]>(`${BASE}/suggestions`);
export const getIncomePaymentChoices = () => apiRequest<IncomePayment[]>(`${BASE}/payments`);
export const dismissIncomeSuggestion = (seriesIds: string[]) =>
  apiRequest<void>(`${BASE}/suggestions/dismissals`, { method: "POST", body: JSON.stringify({ series_ids: seriesIds }) });
export const createIncomeSource = (source: IncomeSourceInput) =>
  apiRequest<IncomeSource>(BASE, { method: "POST", body: JSON.stringify(toInput(source)) });
export const updateIncomeSource = ({ id, ...source }: IncomeSource) =>
  apiRequest<IncomeSource>(`${BASE}/${id}`, { method: "PUT", body: JSON.stringify(toInput(source)) });

function toInput(source: IncomeSourceInput & { payments?: unknown }): IncomeSourceInput {
  const { name, schedule, day_of_month, every_days, anchor_date, weekend_rule, series_ids } = source;
  return { name, schedule, day_of_month, every_days, anchor_date, weekend_rule, series_ids };
}
export const deleteIncomeSource = (id: string) => apiRequest<void>(`${BASE}/${id}`, { method: "DELETE" });
// Whether a credit was this income's pay or extra (a bonus, a 13th salary).
export const answerIncomePay = (incomeId: string, transactionId: string, isPay: boolean) =>
  apiRequest<void>(`${BASE}/${incomeId}/answers`, {
    method: "PUT",
    body: JSON.stringify({ transaction_id: transactionId, is_pay: isPay }),
  });
