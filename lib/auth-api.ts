const API_URL = process.env.NEXT_PUBLIC_API_URL;

// Savings config lives in its own resource now - see lib/savings-api.ts -
// a user can have several goals, so it's not a field on AuthUser, same as
// items aren't embedded here either.
export interface AuthUser {
  id: string;
  name: string;
  username: string;
  email: string;
  currency: string;
  // NOT NULL, defaults to "PL" for new users (see
  // server/db/migrations/00001_users.sql) -
  // independent of currency, see updateCountry.
  country: string;
  share_categorization_corrections: boolean;
  is_admin: boolean;
}

function apiUrl(path: string): string {
  if (!API_URL) throw new Error("NEXT_PUBLIC_API_URL is not configured");
  return `${API_URL}${path}`;
}

async function postJSON<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(apiUrl(path), {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const message = await res.json().catch(() => null);
    throw new Error(typeof message === "string" ? message : "request failed");
  }
  return res.json();
}

export function signup(input: {
  name: string;
  email: string;
  password: string;
  inviteCode: string;
}): Promise<AuthUser> {
  return postJSON("/auth/signup", {
    name: input.name,
    email: input.email,
    password: input.password,
    invite_code: input.inviteCode,
  });
}

export function login(input: { email: string; password: string }): Promise<AuthUser> {
  return postJSON("/auth/login", input);
}

export async function logout(): Promise<void> {
  await fetch(apiUrl("/auth/logout"), { method: "POST", credentials: "include" });
}

export async function me(): Promise<AuthUser | null> {
  const res = await fetch(apiUrl("/auth/me"), { credentials: "include" });
  if (!res.ok) return null;
  return res.json();
}

export async function updateCurrency(currency: string): Promise<void> {
  const res = await fetch(apiUrl("/users/me/currency"), {
    method: "PATCH",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ currency }),
  });
  if (!res.ok) throw new Error("failed to update currency");
}

export async function updateCountry(country: string): Promise<void> {
  const res = await fetch(apiUrl("/users/me/country"), {
    method: "PATCH",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ country }),
  });
  if (!res.ok) throw new Error("failed to update country");
}

export async function updateCategorizationOptIn(value: boolean): Promise<void> {
  const res = await fetch(apiUrl("/users/me/categorization-opt-in"), {
    method: "PATCH",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ share_categorization_corrections: value }),
  });
  if (!res.ok) throw new Error("failed to update categorization opt-in");
}
