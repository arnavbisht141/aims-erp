import { expect, expectNoHorizontalOverflow, PERSONA, signInAs, test } from "./fixtures";

/**
 * docs/08: every screen works one-handed at 390px. This walks the main screens as a 1st year and as
 * council and checks for sideways scroll, a visible primary heading and the bottom nav on phones.
 */
const MEMBER_ROUTES = [
  "/",
  "/meets",
  "/projects",
  "/collab",
  "/opportunities",
  "/resources",
  "/learning",
  "/tasks",
  "/polls",
  "/announcements",
  "/events",
  "/content",
  "/people",
  "/me",
  "/notifications",
  "/settings",
];
const COUNCIL_ROUTES = [
  "/admin",
  "/admin/members",
  "/admin/roles",
  "/admin/audit",
  "/admin/settings",
  "/meets/stats",
  "/meets/excuses",
];

for (const route of MEMBER_ROUTES) {
  test(`member: ${route} fits the screen`, async ({ page }, testInfo) => {
    await signInAs(page, PERSONA.firstYear, route);
    await expect(page.locator("main")).toBeVisible();
    await expectNoHorizontalOverflow(page);
    if (testInfo.project.name === "mobile") {
      await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
    }
  });
}

for (const route of COUNCIL_ROUTES) {
  test(`council: ${route} fits the screen`, async ({ page }) => {
    await signInAs(page, PERSONA.techAdmin, route);
    await expect(page.locator("main")).toBeVisible();
    await expectNoHorizontalOverflow(page);
  });
}

test("tap targets in the bottom nav are at least 44px", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "mobile", "phone layout only");
  await signInAs(page, PERSONA.firstYear);
  const links = page.getByRole("navigation", { name: "Main" }).getByRole("link");
  const count = await links.count();
  expect(count).toBeGreaterThan(2);
  for (let i = 0; i < count; i++) {
    const box = await links.nth(i).boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
  }
});
