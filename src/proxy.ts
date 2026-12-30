import { NextResponse, type NextRequest } from "next/server";

/**
 * Optimistic redirect only (docs/03 §8): if there's no session cookie on a protected path, send the
 * visitor to /sign-in. This is NOT a security boundary; the data access layer is.
 */
const PUBLIC_PREFIXES = [
  "/sign-in",
  "/not-on-list",
  "/api/auth",
  "/api/dev",
  "/api/cron",
  "/_next",
  "/favicon",
  "/icon",
  "/apple-icon",
  "/manifest",
  "/robots",
];

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  if (PUBLIC_PREFIXES.some((p) => pathname.startsWith(p))) return NextResponse.next();
  const hasSession = request.cookies.getAll().some((c) => c.name.endsWith("better-auth.session_token"));
  if (hasSession) return NextResponse.next();
  const url = new URL("/sign-in", request.url);
  if (pathname !== "/") url.searchParams.set("next", pathname + search);
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
};
