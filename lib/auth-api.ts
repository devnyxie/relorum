import { apiRequest, apiUrl } from "./api-config";
import type { ItemSortId } from "./item-sort";
import { signupRegion } from "./regions";
import type { TrackedLayout, WishlistLayout } from "./view-settings";

// The owner runs this instance; admins help run it (Settings > Instance),
// and only the owner makes them.
export type Role = "owner" | "admin" | "member";

export const managesInstance = (role: Role | undefined) => role === "owner" || role === "admin";

export interface AuthUser {
  id: string;
  first_name: string;
  last_name: string;
  email: string;
  // What totals add up in; every amount keeps its own currency.
  primary_currency: string;
  // NOT NULL, defaults to "PL" for new users (see
  // server/db/migrations/00001_users.sql) -
  // independent of currency.
  country: string;
  // IANA zone ("Europe/Berlin"): month boundaries and "today" follow it.
  timezone: string;
  preferences: Preferences;
  role: Role;
  // The release whose notes were last dismissed (see lib/changelog.ts).
  last_seen_version: string | null;
  // null until the setup wizard (/setup) is finished or skipped.
  setup_completed_at: string | null;
  created_at: string;
  // When the profile picture last changed; null without one.
  avatar_updated_at: string | null;
}

export interface Preferences {
  share_categorization_corrections: boolean;
  // With two or more banks, Expenses opens on the all-banks Overview.
  show_expenses_overview: boolean;
  tracked_layout: TrackedLayout;
  tracked_sort: ItemSortId;
  tracked_sort_desc: boolean;
  wishlist_layout: WishlistLayout;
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

// A password account that has to enter the code we just emailed before it
// gets a session.
export interface VerificationRequired {
  status: "verification_required";
  email: string;
  // False when the mail server refused the code.
  sent: boolean;
}

export function needsVerification(result: AuthUser | VerificationRequired): result is VerificationRequired {
  return "status" in result && result.status === "verification_required";
}

export function signup(input: {
  firstName: string;
  lastName: string;
  email: string;
  password: string;
  invite?: string;
}): Promise<AuthUser | VerificationRequired> {
  return postJSON("/auth/signup", {
    first_name: input.firstName,
    last_name: input.lastName,
    email: input.email,
    password: input.password,
    invite: input.invite,
    ...signupRegion(),
  });
}

export function login(input: { email: string; password: string }): Promise<AuthUser | VerificationRequired> {
  return postJSON("/auth/login", input);
}

export async function verifyEmail(input: { email: string; code: string }): Promise<AuthUser> {
  return postJSON("/auth/verify-email", input);
}

// Codes are only ever "sent": the server never says whether the email has
// an account.
export function resendVerification(email: string): Promise<void> {
  return apiRequest("/auth/verify-email/resend", { method: "POST", body: JSON.stringify({ email }) });
}

export function forgotPassword(email: string): Promise<void> {
  return apiRequest("/auth/password/forgot", { method: "POST", body: JSON.stringify({ email }) });
}

export function resetPassword(input: { email: string; code: string; password: string }): Promise<AuthUser> {
  return postJSON("/auth/password/reset", input);
}

export type OAuthProvider = "google" | "github";

// Plain top-level navigation targets (window.location), never fetched -
// GET /auth/{provider}/start redirects into the provider's consent screen
// and the flow ends in a server-side redirect back to this app. "link"
// connects the provider to the signed-in account; returnTo is the page to
// land on afterwards.
export function oauthStartURL(
  provider: OAuthProvider,
  flow: "signup" | "signin" | "link",
  options: { invite?: string; returnTo?: string } = {},
): string {
  const params = new URLSearchParams({ flow });
  if (options.invite) params.set("invite", options.invite);
  if (options.returnTo) params.set("return_to", options.returnTo);
  if (flow === "signup") {
    for (const [key, value] of Object.entries(signupRegion())) if (value) params.set(key, value);
  }
  return apiUrl(`/auth/${provider}/start?${params.toString()}`);
}

export async function logout(): Promise<void> {
  await fetch(apiUrl("/auth/logout"), { method: "POST", credentials: "include" });
}

export async function me(): Promise<AuthUser | null> {
  const res = await fetch(apiUrl("/auth/me"), { credentials: "include" });
  if (!res.ok) return null;
  return res.json();
}

export async function updatePrimaryCurrency(currency: string): Promise<void> {
  const res = await fetch(apiUrl("/users/me/primary-currency"), {
    method: "PATCH",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ primary_currency: currency }),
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

export async function updateCountry(country: string): Promise<void> {
  const res = await fetch(apiUrl("/users/me/country"), {
    method: "PATCH",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ country }),
  });
  if (!res.ok) throw new Error("failed to update country");
}

// Finishing and skipping setup are the same thing to the server.
export async function completeSetup(): Promise<void> {
  const res = await fetch(apiUrl("/users/me/setup/complete"), { method: "POST", credentials: "include" });
  if (!res.ok) throw new Error("failed to complete setup");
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

export async function updatePreferences(patch: Partial<Preferences>): Promise<Preferences> {
  const res = await fetch(apiUrl("/users/me/preferences"), {
    method: "PATCH",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(patch),
  });
  if (!res.ok) throw new Error("failed to save preferences");
  return res.json();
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
  provider: OAuthProvider;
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

// Keeps the picture's centered square.
export function uploadAvatar(file: File): Promise<{ avatar_updated_at: string }> {
  const form = new FormData();
  form.append("file", file);
  return apiRequest("/users/me/avatar", { method: "PUT", body: form });
}

export function deleteAvatar(): Promise<void> {
  return apiRequest("/users/me/avatar", { method: "DELETE" });
}

// With email set up, a code goes to the new address and `pending` names it;
// without, the change is made at once and `user` is the result.
export function changeEmail(input: { email: string; password: string }): Promise<{ pending?: string; user?: AuthUser }> {
  return apiRequest("/users/me/email", { method: "POST", body: JSON.stringify(input) });
}

export function confirmEmailChange(code: string): Promise<AuthUser> {
  return apiRequest("/users/me/email/confirm", { method: "POST", body: JSON.stringify({ code }) });
}

// The server answers "reauth_required" when the session isn't recent enough
// for the action (see reauthenticate).
export const REAUTH_REQUIRED = "reauth_required";

// Confirms the password and swaps in a fresh session.
export function reauthenticate(password: string): Promise<void> {
  return apiRequest("/auth/reauth", { method: "POST", body: JSON.stringify({ password }) });
}

// "last_sign_in_method" when it's the only way left into the account.
export const LAST_SIGN_IN_METHOD = "last_sign_in_method";

export function unlinkLogin(provider: OAuthProvider): Promise<void> {
  return apiRequest(`/users/me/logins/${provider}`, { method: "DELETE" });
}

export function deleteAccount(input: { email: string; password: string }): Promise<void> {
  return apiRequest("/users/me", { method: "DELETE", body: JSON.stringify(input) });
}
