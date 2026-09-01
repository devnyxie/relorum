const API_URL = process.env.NEXT_PUBLIC_API_URL;

function apiUrl(path: string): string {
  if (!API_URL) throw new Error("NEXT_PUBLIC_API_URL is not configured");
  return `${API_URL}${path}`;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(apiUrl(path), { credentials: "include", ...init });
  if (!res.ok) {
    const message = await res.json().catch(() => null);
    throw new Error(typeof message === "string" ? message : "request failed");
  }
  return res.json();
}

export type SavingsGoalType = "pillow" | "goal";

// A user can hold at most one "pillow" (flat, always-reserved, untitled -
// server enforces this with a unique index) plus any number of named
// "goal" rows, each accruing independently on its own monthly schedule.
// There's no separate "bank" type - an uncapped goal (no target) is that
// same mechanic, just with a name.
export interface SavingsGoal {
  id: string;
  type: SavingsGoalType;
  name?: string;
  // pillow: the flat reserved amount. goal: the monthly accrual step.
  value: string;
  // goal only - the ceiling the reserve stops growing at. Absent means
  // uncapped.
  target?: string;
  // The live computed reserve (see computeGoalReserve in
  // server/savings_goals.go) - what's actually protected from "safe to
  // spend" right now.
  reserve: string;
  extraContributions: string;
}

export function getSavingsGoals(): Promise<SavingsGoal[]> {
  return request("/users/me/savings-goals");
}

export function createSavingsGoal(input: {
  type: SavingsGoalType;
  name?: string;
  value: number;
  target?: number;
}): Promise<SavingsGoal[]> {
  return request("/users/me/savings-goals", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      type: input.type,
      name: input.name ?? "",
      value: input.value,
      target: input.target ?? null,
    }),
  });
}

// Never touches a goal's schedule (started_at) or accumulated
// contributions - only POST .../reset restarts those. Sending no target
// clears it (uncaps the goal).
export function updateSavingsGoal(
  id: string,
  input: { name?: string; value: number; target?: number },
): Promise<SavingsGoal[]> {
  return request(`/users/me/savings-goals/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: input.name ?? "",
      value: input.value,
      target: input.target ?? null,
    }),
  });
}

export function deleteSavingsGoal(id: string): Promise<SavingsGoal[]> {
  return request(`/users/me/savings-goals/${id}`, { method: "DELETE" });
}

// Restarts a "goal"'s accrual from now and clears its contributions.
// Manual and explicit - the schedule never resets itself. Not available
// for a "pillow" (flat, nothing to reset).
export function resetSavingsGoal(id: string): Promise<SavingsGoal[]> {
  return request(`/users/me/savings-goals/${id}/reset`, { method: "POST" });
}

// A one-off manual top-up on top of a goal's monthly schedule - adds
// permanently, any number of times. Doesn't change the recurring pace,
// just the running total. Not available for a "pillow".
export function contributeSavingsGoal(id: string, amount: number): Promise<SavingsGoal[]> {
  return request(`/users/me/savings-goals/${id}/contribute`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ amount }),
  });
}
