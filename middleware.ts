import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

const ALWAYS_ALLOWED = ["/marketing", "/signin", "/signup", "/forgot-password"];
const ALWAYS_ALLOWED_PREFIXES = ["/legal"];

// Marketing is the default for anyone without a session - not gated by an
// env var anymore, since login itself is now what decides who gets past it.
// Signed-in visitors go straight to the app; everyone else lands on
// /marketing regardless of which path they asked for (aside from the
// always-allowed pages above, reachable either way).
//
// This is a cheap presence-only cookie check - no DB round-trip from Edge
// middleware - so it's not the authoritative access check. A cookie can be
// present but its session expired/revoked server-side; GET /auth/me
// (client-side, lib/auth-context.tsx) and requireAuth (server-side, on
// every real API call in server/auth.go) are what actually enforce access.
export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (
    ALWAYS_ALLOWED.includes(pathname) ||
    ALWAYS_ALLOWED_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))
  ) {
    return NextResponse.next();
  }

  if (!request.cookies.get("session")) {
    return NextResponse.redirect(new URL("/marketing", request.url));
  }

  return NextResponse.next();
}

export const config = {
  // Match only app routes and skip API/static files.
  matcher: ["/((?!api|_next|.*\\..*).*)"],
};
