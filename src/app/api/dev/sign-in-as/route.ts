import { NextResponse, type NextRequest } from "next/server";
import { devLogin } from "@/server/auth/dev-login";
import { safeNextPath } from "@/lib/safe-redirect";

/** GET /api/dev/sign-in-as?email=…&next=/ (404 in production, see src/server/auth/dev-login.ts). */
export async function GET(request: NextRequest) {
  const email = request.nextUrl.searchParams.get("email") ?? "";
  const result = await devLogin(email);
  if (!result.ok) return new NextResponse(null, { status: result.status });
  const res = NextResponse.redirect(
    new URL(safeNextPath(request.nextUrl.searchParams.get("next")), request.url),
  );
  res.cookies.set(result.cookie.name, result.cookie.value, {
    httpOnly: true,
    sameSite: "lax",
    secure: false,
    path: "/",
    maxAge: result.cookie.maxAge,
  });
  return res;
}
