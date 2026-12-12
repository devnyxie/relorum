import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

// Where the Go API listens, as this server reaches it. Read per request, so
// one image runs anywhere.
const apiUrl = () => (process.env.API_URL ?? "http://localhost:8090").replace(/\/$/, "");

const PUBLIC_PAGES = ["/signin", "/signup", "/forgot-password"];

// The browser talks to one origin: /api/* is passed to the Go API here, so
// the session cookie, bank redirects and sign-in callbacks share one address.
//
// For pages, only the cookie's presence is checked; the API decides whether
// the session is real (GET /auth/me, RequireAuth).
export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  if (pathname === "/api" || pathname.startsWith("/api/")) {
    return NextResponse.rewrite(new URL(pathname.slice(4) + search, apiUrl()));
  }

  if (PUBLIC_PAGES.includes(pathname) || request.cookies.get("session")) {
    return NextResponse.next();
  }
  return NextResponse.redirect(new URL("/signin", request.url));
}

export const config = {
  matcher: ["/((?!_next|.*\\.[a-z0-9]+$).*)", "/api/:path*"],
};
