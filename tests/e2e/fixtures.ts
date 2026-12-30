import { expect, test as base, type Page } from "@playwright/test";
import type { DEV_PERSONAS } from "../../src/lib/dev-personas";

export type PersonaEmail = (typeof DEV_PERSONAS)[number]["email"];

export const PERSONA = {
  firstYear: "arjun.nair@example.com",
  coHead: "dev.khanna@example.com",
  council: "ananya.iyer@example.com",
  honorable: "riya.malhotra@example.com",
  attendanceManager: "meher.gill@example.com",
  techAdmin: "arnav.admin@example.com",
  notOnboarded: "nia.joiner@example.com",
} as const satisfies Record<string, PersonaEmail>;

/** Signs in through the dev persona route (real Better Auth session, same hooks as Google). */
export async function signInAs(page: Page, email: PersonaEmail, next = "/") {
  const response = await page.goto(
    `/api/dev/sign-in-as?email=${encodeURIComponent(email)}&next=${encodeURIComponent(next)}`,
  );
  expect(response?.status(), `dev sign-in for ${email}`).toBeLessThan(400);
  if (new URL(page.url()).pathname === "/") await dismissCelebration(page);
}

/**
 * Seeded members have badges they haven't seen yet, so Home opens the one-time celebration sheet,
 * which (correctly) makes the rest of the page inert. Dismiss it the way a member would.
 */
export async function dismissCelebration(page: Page) {
  const nice = page.getByRole("button", { name: "Nice" });
  const shown = await nice
    .waitFor({ state: "visible", timeout: 5_000 })
    .then(() => true)
    .catch(() => false);
  if (!shown) return;
  await nice.click();
  await expect(nice).toBeHidden();
}

/** Fails if the page scrolls sideways: the commonest 390px layout bug. */
export async function expectNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow, "horizontal overflow in px").toBeLessThanOrEqual(1);
}

export const test = base;
export { expect };
