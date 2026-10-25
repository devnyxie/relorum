import { apiRequest } from "./api-config";

const request = apiRequest;

const jsonInit = (method: string, body: unknown): RequestInit => ({ method, body: JSON.stringify(body) });

// Money set aside on (or, as an adjustment, taken back from) an account.
export interface GoalContribution {
  id: string;
  accountId: string;
  // In the account's currency. Signed - an 'adjustment' (see
  // setGoalHoldings) can be negative; a deposit never is.
  amount: string;
  occurredAt: string;
  source: "manual" | "scheduled" | "adjustment";
}

// What one account holds for a goal: amount in the account's currency,
// inGoalCurrency at today's rate (null when no rate covers it).
export interface GoalHolding {
  accountId: string;
  amount: string;
  inGoalCurrency: string | null;
}

export interface GoalSchedule {
  // The account each auto-save sets money aside on; amount is in its currency.
  accountId: string;
  // Always a concrete, ready-to-display number when present - for "auto"
  // mode this is the server's live suggested pace (resolveScheduleAmount
  // in server/goals/goals.go), never a value this app computes itself.
  // Absent only when "auto" has nothing to derive a pace from yet (no
  // target/date on the goal).
  amount?: string;
  mode: "fixed" | "auto";
  dayOfMonth: number;
  active: boolean;
}

export interface GoalNextContribution {
  date: string;
  accountId: string;
  amount: string;
}

// A user can hold any number of named goals (an iPhone, an apartment down
// payment, a car), each with its own contribution ledger - see
// server/goals/goals.go. Progress is always the live sum of
// `contributions`, never a cached counter; suggestedMonthlyPace is
// recalculated server-side every fetch from (target - progress) /
// monthsRemaining, so it adapts to deposits/missed months instead of
// being fixed once at creation.
// How far ahead a goal's target date can be picked.
export const GOAL_YEARS_AHEAD = 30;

export interface Goal {
  id: string;
  name: string;
  // Same catalog-key/custom-upload split as Item's iconKey/customIconId
  // (lib/domain.ts) - both pick through the exact same IconPickerModal
  // and render through the exact same IconTile (see item-icon.tsx,
  // goal-icon.tsx). Neither set means "use the fixed default" - GoalIcon's
  // job, not something encoded here.
  iconKey?: string;
  customIconId?: string;
  target?: string;
  targetDate?: string;
  progress: string;
  suggestedMonthlyPace?: string;
  schedule?: GoalSchedule;
  nextContribution?: GoalNextContribution;
  completed: boolean;
  // Largest first.
  holdings: GoalHolding[];
  contributions: GoalContribution[];
  // Target, progress and pace are in currency, the goal's own; primaryRate
  // converts to the primary currency at today's rate, null when unrated.
  currency: string;
  primaryRate: number | null;
}

export function getGoals(): Promise<Goal[]> {
  return request("/users/me/goals");
}

// Every mutation below returns just the one goal it affected (matching
// items-api.ts's single-resource convention), not the whole list -
// callers merge it into local state instead of replacing the array.
// deleteGoal is the one exception: once a goal is gone there's no single
// resource left to return, so it comes back as the remaining list.

export interface GoalIconInput {
  iconKey?: string;
  customIconId?: string;
}

export function createGoal(
  input: { name: string; currency: string; target?: number; targetDate?: string } & GoalIconInput,
): Promise<Goal> {
  return request(
    "/users/me/goals",
    jsonInit("POST", {
      name: input.name,
      currency: input.currency,
      iconKey: input.iconKey ?? null,
      customIconId: input.customIconId ?? null,
      target: input.target ?? null,
      targetDate: input.targetDate ?? null,
    }),
  );
}

// A new currency converts the target once at today's rate; the money set
// aside stays as it is.
export function updateGoal(
  id: string,
  input: { name: string; currency?: string; target?: number; targetDate?: string } & GoalIconInput,
): Promise<Goal> {
  return request(
    `/users/me/goals/${id}`,
    jsonInit("PATCH", {
      name: input.name,
      currency: input.currency ?? null,
      iconKey: input.iconKey ?? null,
      customIconId: input.customIconId ?? null,
      target: input.target ?? null,
      targetDate: input.targetDate ?? null,
    }),
  );
}

export function deleteGoal(id: string): Promise<Goal[]> {
  return request(`/users/me/goals/${id}`, { method: "DELETE" });
}

// Setting aside more than an account has free comes back as a confirmation
// naming those accounts instead of committing; retry with force once the
// user has seen it - see server/goals/money.go's setAside.
export interface NeedsConfirmation {
  needsConfirmation: true;
  accounts: { accountId: string; free: string; currency: string }[];
}

// An amount set aside on an account: in the account's currency (amount),
// or in the goal's (goalAmount), which the server converts at today's rate.
export type AccountAmount = { accountId: string } & ({ amount: number } | { goalAmount: number });

// A one-off deposit on one account.
export function contributeGoal(
  id: string,
  input: AccountAmount,
  force = false,
): Promise<Goal | NeedsConfirmation> {
  return request(`/users/me/goals/${id}/contribute`, jsonInit("POST", { ...input, force }));
}

// Sets what the goal holds on each named account (0 releases it); accounts
// not named keep theirs. Each change is recorded as an adjustment.
export function setGoalHoldings(
  id: string,
  holdings: AccountAmount[],
  force = false,
): Promise<Goal | NeedsConfirmation> {
  return request(`/users/me/goals/${id}/holdings`, jsonInit("PUT", { holdings, force }));
}

// Upserts the goal's one recurring auto-save schedule. `amount`, in the
// account's currency, is required for "fixed" and ignored (omit it) for
// "auto" - the server derives auto's amount itself.
export type ScheduleInput = { accountId: string; mode: "fixed" | "auto"; amount?: number; dayOfMonth: number; active: boolean };

export function setGoalSchedule(id: string, input: ScheduleInput): Promise<Goal> {
  return request(`/users/me/goals/${id}/schedule`, jsonInit("PUT", input));
}

// Turns auto-save off without forgetting which month it already saved for.
export function pauseGoalSchedule(id: string): Promise<Goal> {
  return request(`/users/me/goals/${id}/schedule/pause`, { method: "POST" });
}

// Marks a goal done (the thing was bought/paid for) - releases its
// reserved amount from "safe to spend".
export function completeGoal(id: string): Promise<Goal> {
  return request(`/users/me/goals/${id}/complete`, { method: "POST" });
}

// Reverses completeGoal - puts the goal (and its progress) back among the
// active ones, so it counts against "safe to spend" again. Same
// POST-sets/DELETE-removes shape as the schedule endpoints above.
export function reopenGoal(id: string): Promise<Goal> {
  return request(`/users/me/goals/${id}/complete`, { method: "DELETE" });
}
