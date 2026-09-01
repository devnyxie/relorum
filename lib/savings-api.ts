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

// A user can hold any number of named savings goals, each accruing
// independently on its own monthly schedule. There's no separate
// "pillow"/"bank" type - a flat, always-reserved amount is just a goal
// whose target equals its own monthly amount (it reaches that cap
// immediately and holds there forever), and an uncapped goal is one with
// no target at all.
export interface SavingsGoal {
  id: string;
  name: string;
  // The monthly accrual step.
  value: string;
  // The ceiling the reserve stops growing at. Absent means uncapped.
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
  name: string;
  value: number;
  target?: number;
}): Promise<SavingsGoal[]> {
  return request("/users/me/savings-goals", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: input.name, value: input.value, target: input.target ?? null }),
  });
}

// Never touches a goal's schedule (started_at) or accumulated
// contributions - only POST .../reset restarts those. Sending no target
// clears it (uncaps the goal).
export function updateSavingsGoal(
  id: string,
  input: { name: string; value: number; target?: number },
): Promise<SavingsGoal[]> {
  return request(`/users/me/savings-goals/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: input.name, value: input.value, target: input.target ?? null }),
  });
}

export function deleteSavingsGoal(id: string): Promise<SavingsGoal[]> {
  return request(`/users/me/savings-goals/${id}`, { method: "DELETE" });
}

// Restarts a goal's accrual from now and clears its contributions.
// Manual and explicit - a goal never resets itself.
export function resetSavingsGoal(id: string): Promise<SavingsGoal[]> {
  return request(`/users/me/savings-goals/${id}/reset`, { method: "POST" });
}

// A one-off manual top-up on top of a goal's monthly schedule - adds
// permanently, any number of times. Doesn't change the recurring pace,
// just the running total.
export function contributeSavingsGoal(id: string, amount: number): Promise<SavingsGoal[]> {
  return request(`/users/me/savings-goals/${id}/contribute`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ amount }),
  });
}
