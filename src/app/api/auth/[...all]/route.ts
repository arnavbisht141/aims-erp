import { getAuth } from "@/server/auth";

// Better Auth's handler: OAuth redirects and callbacks, session endpoints, sign-out.
export async function GET(request: Request) {
  return getAuth().handler(request);
}

export async function POST(request: Request) {
  return getAuth().handler(request);
}
