// What the auth pages show when something fails, in the interface's voice.

const OAUTH_ERRORS: Record<string, string> = {
  oauth_invite_required: "Enter your invite code, then continue with Google or GitHub again.",
  oauth_no_account: "There's no account for that login yet. Create one first.",
};

export function oauthErrorMessage(code: string): string {
  return OAUTH_ERRORS[code] ?? "That sign-in didn't go through. Try again.";
}

// The server's terse wording, said the way a person would.
const SERVER_ERRORS: Record<string, string> = {
  "invalid email or password": "That email and password don't match an account.",
  "invalid invite code": "That invite code isn't valid.",
  "email already registered": "There's already an account with this email. Sign in instead.",
};

// fetch throws a TypeError when the request never reached the API, which
// is a different problem from a wrong password and needs saying so.
export function authErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof TypeError) return "Couldn't reach Relorum. Check your connection and try again.";
  if (!(err instanceof Error) || err.message === "request failed") return fallback;
  return SERVER_ERRORS[err.message] ?? err.message.charAt(0).toUpperCase() + err.message.slice(1);
}

// Links between the auth pages carry what was already typed.
export function authHref(path: string, params: Record<string, string | null | undefined>): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value?.trim()) query.set(key, value.trim());
  const qs = query.toString();
  return qs ? `${path}?${qs}` : path;
}
