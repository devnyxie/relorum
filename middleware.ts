import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

// Diverts the marketing/product fork out of the page tree so the real
// product Home page can live in the same persistent app-shell layout as
// Items/Calendar/Settings (see app/(app)/layout.tsx). Scoped to "/" only -
// every other route's behavior (including that /items, /calendar,
// /settings are never gated by COMING_SOON) is unaffected.
export function middleware(request: NextRequest) {
  if (process.env.COMING_SOON === "true") {
    return NextResponse.rewrite(new URL("/marketing", request.url));
  }
}

export const config = {
  matcher: "/",
};
