import { apiRequest, apiUrl } from "./api-config";

// Goals config lives in its own resource now - see lib/goals-api.ts - a
// user can have several goals, so it's not a field on AuthUser, same as
// items aren't embedded here either.
export interface AuthUser {
  id: string;
  first_name: string;
  last_name: string;
  username: string;
  email: string;
  currency: string;
  // NOT NULL, defaults to "PL" for new users (see
  // server/db/migrations/00001_users.sql) -
  // independent of currency.
  country: string;
  // IANA zone ("Europe/Berlin"): month boundaries and "today" follow it.
  timezone: string;
  share_categorization_corrections: boolean;
  is_admin: boolean;
  // The release whose notes were last dismissed (see lib/changelog.ts).
  last_seen_version: string | null;
  created_at: string;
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
  firstName: string;
  lastName: string;
  email: string;
  password: string;
  inviteCode: string;
  currency?: string;
  timezone?: string;
}): Promise<AuthUser> {
  return postJSON("/auth/signup", {
    first_name: input.firstName,
    last_name: input.lastName,
    email: input.email,
    password: input.password,
    invite_code: input.inviteCode,
    currency: input.currency,
    timezone: input.timezone,
  });
}

export function login(input: { email: string; password: string }): Promise<AuthUser> {
  return postJSON("/auth/login", input);
}

// googleAuthURL/githubAuthURL are plain top-level navigation targets
// (window.location, or a bare <a href>), never fetched - GET /auth/
// {provider}/start redirects the browser straight into the provider's
// consent screen and the whole flow ends in a server-side redirect back
// to this app, so there's no JSON response here to await.
function oauthStartURL(provider: "google" | "github", flow: "signup" | "signin", inviteCode?: string): string {
  const params = new URLSearchParams({ flow });
  if (inviteCode) params.set("invite_code", inviteCode);
  return apiUrl(`/auth/${provider}/start?${params.toString()}`);
}

export function googleAuthURL(flow: "signup" | "signin", inviteCode?: string): string {
  return oauthStartURL("google", flow, inviteCode);
}

export function githubAuthURL(flow: "signup" | "signin", inviteCode?: string): string {
  return oauthStartURL("github", flow, inviteCode);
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
  if (!res.ok) {
    const message = await res.json().catch(() => null);
    throw new Error(typeof message === "string" ? message : "failed to update currency");
  }
}

export interface CurrencyOption {
  code: string;
  name: string;
}

export async function listCurrencies(): Promise<CurrencyOption[]> {
  const res = await fetch(apiUrl("/currencies"));
  if (!res.ok) throw new Error("failed to load currencies");
  return res.json();
}

export async function updateTimezone(timezone: string): Promise<void> {
  const res = await fetch(apiUrl("/users/me/timezone"), {
    method: "PATCH",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ timezone }),
  });
  if (!res.ok) throw new Error("failed to update time zone");
}

export async function updateLastSeenVersion(version: string): Promise<void> {
  const res = await fetch(apiUrl("/users/me/last-seen-version"), {
    method: "PATCH",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ version }),
  });
  if (!res.ok) throw new Error("failed to save what's new");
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

// null switches the Flexible widget back to its automatic cushion.
export async function updateFlexibleCushion(amount: number | null): Promise<void> {
  const res = await fetch(apiUrl("/users/me/flexible-cushion"), {
    method: "PATCH",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ amount }),
  });
  if (!res.ok) throw new Error("failed to update cushion");
}

export interface LinkedLogin {
  provider: "google" | "github";
  linked_at: string;
}

export interface AccountSecurity {
  has_password: boolean;
  logins: LinkedLogin[];
}

export function getAccountSecurity(): Promise<AccountSecurity> {
  return apiRequest("/users/me/security");
}

export function updateProfile(input: { first_name: string; last_name: string }): Promise<AuthUser> {
  return apiRequest("/users/me/profile", { method: "PATCH", body: JSON.stringify(input) });
}

// Signs out every other session. currentPassword is ignored by the server
// when the account has no password yet.
export function changePassword(input: { current_password: string; new_password: string }): Promise<void> {
  return apiRequest("/users/me/password", { method: "PUT", body: JSON.stringify(input) });
}

// The server answers "reauth_required" when an account without a password
// hasn't signed in recently enough to stand in for one.
export const REAUTH_REQUIRED = "reauth_required";

export function deleteAccount(input: { email: string; password: string }): Promise<void> {
  return apiRequest("/users/me", { method: "DELETE", body: JSON.stringify(input) });
}
