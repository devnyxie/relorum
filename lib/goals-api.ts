import { apiUrl } from "./api-config";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(apiUrl(path), { credentials: "include", ...init });
  if (!res.ok) {
    const message = await res.json().catch(() => null);
    throw new Error(typeof message === "string" ? message : "request failed");
  }
  return res.json();
}

const jsonInit = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

export interface GoalContribution {
  id: string;
  // Signed - an 'adjustment' row (see adjustGoalProgress) can be negative;
  // a real manual/scheduled deposit never is (the server rejects a
  // non-positive contribute request).
  amount: string;
  occurredAt: string;
  source: "manual" | "scheduled" | "adjustment";
}

export interface GoalSchedule {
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
  amount: string;
}

// A user can hold any number of named goals (an iPhone, an apartment down
// payment, a car), each with its own contribution ledger - see
// server/goals/goals.go. Progress is always the live sum of
// `contributions`, never a cached counter; suggestedMonthlyPace is
// recalculated server-side every fetch from (target - progress) /
// monthsRemaining, so it adapts to deposits/missed months instead of
// being fixed once at creation.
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
  contributions: GoalContribution[];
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
  input: { name: string; target?: number; targetDate?: string } & GoalIconInput,
): Promise<Goal> {
  return request(
    "/users/me/goals",
    jsonInit("POST", {
      name: input.name,
      iconKey: input.iconKey ?? null,
      customIconId: input.customIconId ?? null,
      target: input.target ?? null,
      targetDate: input.targetDate ?? null,
    }),
  );
}

export function updateGoal(
  id: string,
  input: { name: string; target?: number; targetDate?: string } & GoalIconInput,
): Promise<Goal> {
  return request(
    `/users/me/goals/${id}`,
    jsonInit("PATCH", {
      name: input.name,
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

// A manual deposit can't be undone once committed and this app can never
// move real money to back it up, so a deposit that would reserve more
// than the real current balance comes back as a confirmation prompt
// instead of committing - see server/goals/goals.go's ContributeGoal.
// Retry with force:true once the caller has shown that warning and the
// user chose to continue anyway.
export interface NeedsConfirmation {
  needsConfirmation: true;
  currentBalance: string;
  resultingReserve: string;
}

// A one-off manual deposit - adds one ledger row on top of whatever the
// goal's schedule is doing, any number of times.
export function contributeGoal(
  id: string,
  amount: number,
  force = false,
): Promise<Goal | NeedsConfirmation> {
  return request(`/users/me/goals/${id}/contribute`, jsonInit("POST", { amount, force }));
}

// Directly corrects a goal's total progress to `progress` (mirrors
// items-api.ts's adjustStockCount) - the server inserts one signed ledger
// row for just the difference, so a wrong total can be fixed without an
// offsetting deposit that would misrepresent it as a real contribution.
// Same over-balance confirmation flow as contributeGoal, and only on an
// upward correction - see server/goals/goals.go's AdjustGoalProgress.
export function adjustGoalProgress(
  id: string,
  progress: number,
  force = false,
): Promise<Goal | NeedsConfirmation> {
  return request(`/users/me/goals/${id}/progress`, jsonInit("PATCH", { progress, force }));
}

// Upserts the goal's one recurring auto-save schedule. `amount` is
// required for "fixed" and ignored (omit it) for "auto" - the server
// derives auto's amount itself and rejects a fixed schedule with no
// amount.
export function setGoalSchedule(
  id: string,
  input: { mode: "fixed" | "auto"; amount?: number; dayOfMonth: number; active: boolean },
): Promise<Goal> {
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
