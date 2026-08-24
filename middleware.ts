import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

export function middleware(request: NextRequest) {
  if (process.env.COMING_SOON !== "true") {
    return NextResponse.next();
  }

  const { pathname } = request.nextUrl;

  if (pathname === "/marketing") {
    return NextResponse.next();
  }

  return NextResponse.redirect(new URL("/marketing", request.url));
}

export const config = {
  // Match only app routes and skip API/static files.
  matcher: ["/((?!api|_next|.*\\..*).*)"],
};
