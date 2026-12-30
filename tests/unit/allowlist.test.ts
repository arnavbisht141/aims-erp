import { describe, expect, it } from "vitest";
import { decideSignIn, normaliseEmail } from "@/server/auth/allowlist";
import { safeNextPath } from "@/lib/safe-redirect";

describe("sign-in gate (docs/04 §3)", () => {
  const row = (status: "active" | "alumni" | "inactive") => ({ memberId: "m1", status });
  it("rejects emails not on the list — never defaults to anyone", () => {
    expect(decideSignIn(true, null)).toEqual({ ok: false, code: "not_on_list" });
  });
  it("rejects unverified Google emails", () => {
    expect(decideSignIn(false, row("active"))).toEqual({ ok: false, code: "email_unverified" });
  });
  it("rejects inactive members", () => {
    expect(decideSignIn(true, row("inactive"))).toEqual({ ok: false, code: "inactive" });
  });
  it("lets active members and alumni in", () => {
    expect(decideSignIn(true, row("active"))).toEqual({ ok: true, memberId: "m1" });
    expect(decideSignIn(true, row("alumni"))).toEqual({ ok: true, memberId: "m1" });
  });
  it("normalises emails", () =>
    expect(normaliseEmail("  Arjun.Nair@Gmail.COM ")).toBe("arjun.nair@gmail.com"));
});

describe("post-login redirect", () => {
  it.each([
    ["/meets", "/meets"],
    ["//evil.com", "/"],
    ["https://evil.com", "/"],
    ["/\\evil.com", "/"],
    [null, "/"],
  ])("%s → %s", (input, out) => expect(safeNextPath(input)).toBe(out));
});
