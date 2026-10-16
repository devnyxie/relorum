// Single source of truth for reaching the API from the browser - every
// lib/*-api.ts file builds its request URLs through apiUrl() here instead
// of reading NEXT_PUBLIC_API_URL itself.
//
// In production the API lives on its own domain (see server/.env's
// COOKIE_DOMAIN, shared across subdomains), so NEXT_PUBLIC_API_URL there is
// a full origin. In local dev the API is just another port on whatever
// machine is serving this page - and that page might be loaded as
// localhost:3000 (this machine) or a LAN IP (a phone on the same network),
// so baking one fixed hostname into the build breaks whichever origin
// isn't it (the session cookie is host-scoped: SameSite=Lax cookies set for
// one host are never sent on a fetch to another, even same machine).
// NEXT_PUBLIC_API_URL=":8090" (no host) means "same host this page was
// loaded from, this port" - resolved from window.location at call time
// instead of at build time, so both origins work without editing env files
// every time the LAN IP changes.
const configured = process.env.NEXT_PUBLIC_API_URL;

function apiOrigin(): string {
  if (!configured) throw new Error("NEXT_PUBLIC_API_URL is not configured");
  if (configured.startsWith(":")) {
    if (typeof window === "undefined") {
      throw new Error("NEXT_PUBLIC_API_URL=\"" + configured + "\" needs a browser to resolve its host");
    }
    return `${window.location.protocol}//${window.location.hostname}${configured}`;
  }
  return configured;
}

export function isApiConfigured(): boolean {
  return !!configured;
}

export function apiUrl(path: string): string {
  return `${apiOrigin()}${path}`;
}

// A JSON request to the API with the session cookie. A failed request throws
// with the server's message when it sent one. A string body is JSON; without
// the header, fetch sends it as text/plain and the server's Bind ignores it.
export async function apiRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  if (typeof init?.body === "string" && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  const res = await fetch(apiUrl(path), { credentials: "include", ...init, headers });
  if (!res.ok) {
    const message = await res.json().catch(() => null);
    throw new Error(typeof message === "string" ? message : "request failed");
  }
  return res.status === 204 ? (undefined as T) : res.json();
}
