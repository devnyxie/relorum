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

export const getIncomeSources = () => apiRequest<IncomeSource[]>(BASE);
export const getIncomeSuggestions = () => apiRequest<IncomeSuggestion[]>(`${BASE}/suggestions`);
export const createIncomeSource = (source: IncomeSourceInput) =>
  apiRequest<IncomeSource>(BASE, { method: "POST", body: JSON.stringify(source) });
export const updateIncomeSource = ({ id, ...source }: IncomeSource) =>
  apiRequest<IncomeSource>(`${BASE}/${id}`, { method: "PUT", body: JSON.stringify(source) });
export const deleteIncomeSource = (id: string) => apiRequest<void>(`${BASE}/${id}`, { method: "DELETE" });
