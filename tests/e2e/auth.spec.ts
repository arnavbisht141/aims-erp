import { expect, PERSONA, signInAs, test } from "./fixtures";

test.describe("access", () => {
  test("signed-out visitors are sent to sign-in", async ({ page }) => {
    await page.goto("/people");
    await expect(page).toHaveURL(/\/sign-in\?next=%2Fpeople/);
    await expect(page.getByRole("button", { name: /continue with google/i })).toBeVisible();
  });

  test("a forged session cookie gets no data", async ({ page, context, baseURL }) => {
    await context.addCookies([{ name: "better-auth.session_token", value: "forged.value", url: baseURL! }]);
    await page.goto("/people");
    // The proxy lets the cookie through optimistically; the DAL then refuses and redirects.
    await expect(page).toHaveURL(/\/sign-in/);
  });

  test("dev login refuses emails outside the fictional seed domain", async ({ request }) => {
    const res = await request.get("/api/dev/sign-in-as?email=someone@dtu.ac.in", { maxRedirects: 0 });
    expect(res.status()).toBe(400);
  });

  test("a member who hasn't onboarded lands on the welcome flow", async ({ page }) => {
    await signInAs(page, PERSONA.notOnboarded);
    await expect(page).toHaveURL(/\/welcome/);
  });

  test("an onboarded member reaches home", async ({ page }) => {
    await signInAs(page, PERSONA.firstYear);
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole("navigation").first()).toBeVisible();
  });
});

test.describe("permissions", () => {
  test("a 1st year can't use the admin console", async ({ page }) => {
    await signInAs(page, PERSONA.firstYear, "/admin/members");
    await expect(page.getByText(/this page is for/i)).toBeVisible();
    await expect(page.getByRole("button", { name: /add member/i })).toHaveCount(0);
  });

  test("a tech admin can open the admin console", async ({ page }) => {
    await signInAs(page, PERSONA.techAdmin, "/admin");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByText(/this page is for/i)).toHaveCount(0);
  });

  test("a signed-out server action call is refused", async ({ request }) => {
    // Next.js server actions are POSTs with a Next-Action header. Without a session the proxy
    // redirects, and even past the proxy the action() wrapper throws before touching data.
    const res = await request.post("/people", {
      headers: {
        "Next-Action": "0000000000000000000000000000000000000000",
        "Content-Type": "text/plain;charset=UTF-8",
      },
      data: "[]",
      maxRedirects: 0,
    });
    expect([303, 307, 308, 404]).toContain(res.status());
  });
});
