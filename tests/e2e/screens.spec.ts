import { PERSONA, signInAs, test, type PersonaEmail } from "./fixtures";

/**
 * A visual tour for design review, not an assertion suite. Opt-in so CI stays fast:
 *   SCREENSHOTS=1 pnpm test:e2e screens --project=mobile
 * Screenshots land in test-results/screens/<project>/.
 */
test.skip(!process.env.SCREENSHOTS, "set SCREENSHOTS=1 to capture the visual tour");

const TOUR: { name: string; as: PersonaEmail; path: string }[] = [
  { name: "01-home-first-year", as: PERSONA.firstYear, path: "/" },
  { name: "02-home-council", as: PERSONA.council, path: "/" },
  { name: "03-meets", as: PERSONA.firstYear, path: "/meets" },
  { name: "04-projects", as: PERSONA.firstYear, path: "/projects" },
  { name: "05-showcase", as: PERSONA.firstYear, path: "/projects/showcase" },
  { name: "06-collab", as: PERSONA.firstYear, path: "/collab" },
  { name: "07-opportunities", as: PERSONA.firstYear, path: "/opportunities" },
  { name: "08-resources", as: PERSONA.firstYear, path: "/resources" },
  { name: "09-learning", as: PERSONA.firstYear, path: "/learning" },
  { name: "10-polls", as: PERSONA.firstYear, path: "/polls" },
  { name: "11-tasks", as: PERSONA.coHead, path: "/tasks" },
  { name: "12-announcements", as: PERSONA.firstYear, path: "/announcements" },
  { name: "13-people", as: PERSONA.firstYear, path: "/people" },
  { name: "14-me", as: PERSONA.firstYear, path: "/me" },
  { name: "15-notifications", as: PERSONA.firstYear, path: "/notifications" },
  { name: "16-admin", as: PERSONA.techAdmin, path: "/admin" },
  { name: "17-attendance-stats", as: PERSONA.council, path: "/meets/stats" },
  { name: "18-content", as: PERSONA.firstYear, path: "/content" },
  { name: "19-events", as: PERSONA.firstYear, path: "/events" },
  { name: "20-welcome", as: PERSONA.notOnboarded, path: "/" },
];

for (const stop of TOUR) {
  test(`screen: ${stop.name}`, async ({ page }, testInfo) => {
    await signInAs(page, stop.as, stop.path);
    await page.waitForLoadState("networkidle");
    await page.screenshot({
      path: `test-results/screens/${testInfo.project.name}/${stop.name}.png`,
      fullPage: true,
    });
  });
}
