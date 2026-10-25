import type { OAuthProvider } from "./auth-api";

// Which way this browser last signed in, so the sign-in page can point at it.
export type LoginMethod = OAuthProvider | "password";

const KEY = "relorum-last-login";

export function readLastLogin(): LoginMethod | null {
  try {
    const value = window.localStorage.getItem(KEY);
    return value === "google" || value === "github" || value === "password" ? value : null;
  } catch {
    return null;
  }
}

export function rememberLogin(method: LoginMethod) {
  try {
    window.localStorage.setItem(KEY, method);
  } catch {
    // Only a hint; losing it is harmless.
  }
}
