import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET } from "@/app/api/dev/sign-in-as/route";
import { devLogin } from "@/server/auth/dev-login";

/** docs/04 §8: the dev persona login must be impossible in production. CI fails otherwise. */
describe("dev persona login gating", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("returns 404 under production config even with the flag on", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("ENABLE_DEV_LOGIN", "true");
    expect(await devLogin("arjun.nair@example.com")).toEqual({ ok: false, status: 404 });
    const res = await GET(
      new NextRequest("http://localhost/api/dev/sign-in-as?email=arjun.nair@example.com"),
    );
    expect(res.status).toBe(404);
  });

  it("returns 404 in development unless explicitly enabled", async () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("ENABLE_DEV_LOGIN", "");
    const res = await GET(
      new NextRequest("http://localhost/api/dev/sign-in-as?email=arjun.nair@example.com"),
    );
    expect(res.status).toBe(404);
  });

  it("refuses non-seed emails even when enabled", async () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("ENABLE_DEV_LOGIN", "true");
    expect(await devLogin("someone@gmail.com")).toEqual({ ok: false, status: 400 });
  });
});
