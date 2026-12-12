// The API is served under /api on this same origin (see proxy.ts).
export function apiUrl(path: string): string {
  return `/api${path}`;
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
