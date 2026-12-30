import {
  announcements,
  memberBadges,
  opportunities,
  opportunityApplications,
  opportunityReports,
  opportunitySaves,
} from "../../src/server/db/schema";
import type { ScriptDb } from "../lib/db";
import type { SeedCast } from "./base";

const DAY = 86_400_000;
const ago = (days: number) => new Date(Date.now() - days * DAY);
/** End of the IST calendar day `days` from now, as stored by the post form (module 04). */
function deadlineIn(days: number): Date {
  const istDay = new Date(Date.now() + days * DAY + 5.5 * 3_600_000).toISOString().slice(0, 10);
  return new Date(`${istDay}T23:59:59+05:30`);
}

type Seed = {
  key: string;
  by: string;
  title: string;
  organisation: string;
  type: (typeof opportunities.$inferInsert)["type"];
  /** Days from now; negative = already closed; null = rolling. */
  closesIn: number | null;
  postedDaysAgo: number;
  location: "remote" | "onsite" | "hybrid";
  locationText?: string;
  eligibleYears?: number[];
  eligibilityText?: string;
  stipendText?: string;
  tags: string[];
  description: string;
  /** Hidden by a moderator, with the reason the poster sees. */
  hidden?: { by: string; reason: string };
};

/**
 * Fictional organisations and example.com links. A spread the board needs to look real: closing
 * this week, later, rolling and closed; a hidden scam post; saves, reports and tracked
 * applications, including a shared win and an unshared one.
 */
const POSTS: Seed[] = [
  {
    key: "ml_intern",
    by: "dev",
    title: "ML research intern (summer 2027)",
    organisation: "Northwind AI Labs",
    type: "internship",
    closesIn: 5,
    postedDaysAgo: 6,
    location: "remote",
    eligibleYears: [2, 3],
    stipendText: "₹40k a month",
    tags: ["Research", "PyTorch"],
    description:
      "Eight to ten weeks on the applied research team, working on **evaluation for small language models**.\n\n- Comfortable with PyTorch\n- One project you can talk about in depth\n\nI interned here last summer. Happy to look at your application before you send it.",
  },
  {
    key: "monsoon_hack",
    by: "siddharth",
    title: "Hack the Monsoon 2027",
    organisation: "Devspace Collective",
    type: "hackathon",
    closesIn: 3,
    postedDaysAgo: 9,
    location: "onsite",
    locationText: "New Delhi",
    tags: ["Hackathon", "GenAI"],
    description:
      "36-hour hackathon with a climate-and-cities theme. Teams of 2 to 4. Food, mentors and a GPU credit pool for every team.\n\nAIMS usually sends three or four teams. Use **Find teammates** if you need people.",
  },
  {
    key: "crop_challenge",
    by: "dev",
    title: "Crop yield forecasting challenge",
    organisation: "AgriData Foundation",
    type: "competition",
    closesIn: 25,
    postedDaysAgo: 4,
    location: "remote",
    tags: ["Kaggle", "Tabular"],
    description:
      "Forecast district-level yields from weather and satellite features. Public leaderboard, small cash prizes for the top five.",
  },
  {
    key: "nlp_fellowship",
    by: "lavanya",
    title: "Undergraduate research fellowship in NLP",
    organisation: "Institute for Language Technology",
    type: "fellowship",
    closesIn: 40,
    postedDaysAgo: 2,
    location: "hybrid",
    locationText: "Bengaluru",
    eligibleYears: [3, 4],
    eligibilityText: "3rd and 4th years with at least one ML course done.",
    stipendText: "Stipend plus travel",
    tags: ["NLP", "Research"],
    description:
      "A six-month fellowship with a faculty mentor. You'd work on low-resource Indian languages. Ask me about the interview.",
  },
  {
    key: "ds_job",
    by: "yash",
    title: "Graduate data scientist",
    organisation: "Brightline Analytics",
    type: "job",
    closesIn: null,
    postedDaysAgo: 11,
    location: "onsite",
    locationText: "Gurugram",
    eligibleYears: [4],
    tags: ["Data Science", "SQL"],
    description:
      "My team is hiring two freshers. SQL and one solid end-to-end project matter more than your CGPA.",
  },
  {
    key: "women_in_ai",
    by: "riya",
    title: "Women in AI scholarship",
    organisation: "Open Compute Fund",
    type: "scholarship",
    closesIn: 12,
    postedDaysAgo: 8,
    location: "remote",
    tags: ["Scholarship"],
    description:
      "Covers a year of course fees plus a cloud-credits grant. The essay is the main thing they look at.",
  },
  {
    key: "diffusion_talk",
    by: "ishaan",
    title: "Intro to diffusion models (evening talk)",
    organisation: "Delhi ML Meetup",
    type: "event",
    closesIn: 1,
    postedDaysAgo: 3,
    location: "onsite",
    locationText: "Connaught Place",
    tags: ["GenAI", "Talk"],
    description: "Free, but you need to RSVP by the deadline. A few of us are going together from campus.",
  },
  {
    key: "oss_program",
    by: "vikram",
    title: "Open-source contributor program (ML tooling)",
    organisation: "Lumen Foundation",
    type: "internship",
    closesIn: null,
    postedDaysAgo: 13,
    location: "remote",
    stipendText: "Paid per merged milestone",
    tags: ["Open source", "MLOps"],
    description:
      "Rolling intake. Pick an issue tagged `good-first-ml`, get it merged, then apply with the PR link.",
  },
  {
    key: "edge_vision",
    by: "neel",
    title: "Edge vision challenge",
    organisation: "Kestrel Robotics",
    type: "competition",
    closesIn: 9,
    postedDaysAgo: 5,
    location: "remote",
    tags: ["Computer vision", "Edge ML"],
    description:
      "Run object detection under 50 ms on a small board. Hardware kits shipped to shortlisted teams.",
  },
  {
    key: "winter_of_code",
    by: "neel",
    title: "Winter of Code 2026",
    organisation: "Open Source Circle",
    type: "hackathon",
    closesIn: -10,
    postedDaysAgo: 35,
    location: "remote",
    tags: ["Open source", "Hackathon"],
    description: "Month-long open-source sprint with mentors from partner projects.",
  },
  {
    key: "de_intern",
    by: "yash",
    title: "Data engineering intern",
    organisation: "Brightline Analytics",
    type: "internship",
    closesIn: -30,
    postedDaysAgo: 55,
    location: "hybrid",
    locationText: "Gurugram",
    stipendText: "₹30k a month",
    tags: ["Data engineering", "Airflow"],
    description: "Pipelines, Airflow and a lot of SQL. Three-month internship.",
  },
  {
    key: "survey_scam",
    by: "kunal",
    title: "Paid AI survey internship, earn ₹50k a week",
    organisation: "QuickEarn",
    type: "other",
    closesIn: 6,
    postedDaysAgo: 1,
    location: "remote",
    tags: ["Remote"],
    description: "Found this on a group chat.",
    hidden: {
      by: "ananya",
      reason: "This looks like a paid-survey scam. Check where a link comes from before sharing it.",
    },
  },
];

export async function seedOpportunities(db: ScriptDb, cast: SeedCast): Promise<Record<string, string>> {
  const who = (key: string) => {
    const memberId = cast.id[key];
    if (!memberId) throw new Error(`Unknown cast key: ${key}`);
    return memberId;
  };
  const keys: Record<string, string> = {};
  const opp = (key: string) => {
    const oppId = keys[key];
    if (!oppId) throw new Error(`Unknown opportunity key: ${key}`);
    return oppId;
  };
  for (const p of POSTS) {
    const [row] = await db
      .insert(opportunities)
      .values({
        title: p.title,
        organisation: p.organisation,
        type: p.type,
        link: `https://example.com/opportunities/${p.key.replace(/_/g, "-")}`,
        deadline: p.closesIn === null ? null : deadlineIn(p.closesIn),
        locationKind: p.location,
        locationText: p.locationText ?? null,
        eligibleYears: p.eligibleYears ?? [],
        eligibilityText: p.eligibilityText ?? null,
        stipendText: p.stipendText ?? null,
        descriptionMd: p.description,
        tags: p.tags,
        postedBy: who(p.by),
        hiddenAt: p.hidden ? ago(0.5) : null,
        hiddenBy: p.hidden ? who(p.hidden.by) : null,
        hiddenReason: p.hidden?.reason ?? null,
        createdAt: ago(p.postedDaysAgo),
        updatedAt: ago(p.postedDaysAgo),
      })
      .returning({ id: opportunities.id });
    keys[p.key] = row!.id;
  }

  const saves: [string, string][] = [
    ["arjun", "monsoon_hack"],
    ["arjun", "diffusion_talk"],
    ["arjun", "crop_challenge"],
    ["sara", "monsoon_hack"],
    ["sara", "women_in_ai"],
    ["ishaan", "monsoon_hack"],
    ["ishaan", "edge_vision"],
    ["dev", "crop_challenge"],
    ["dev", "ml_intern"],
    ["tanya", "nlp_fellowship"],
    ["meher", "edge_vision"],
    ["zoya", "nlp_fellowship"],
  ];
  await db
    .insert(opportunitySaves)
    .values(saves.map(([m, o]) => ({ memberId: who(m), opportunityId: opp(o) })));

  const applications: {
    who: string;
    opp: string;
    status: (typeof opportunityApplications.$inferInsert)["status"];
    share?: boolean;
    daysAgo: number;
  }[] = [
    { who: "arjun", opp: "monsoon_hack", status: "applied", daysAgo: 2 },
    { who: "arjun", opp: "winter_of_code", status: "rejected", daysAgo: 12 },
    { who: "sara", opp: "monsoon_hack", status: "applied", daysAgo: 1 },
    { who: "dev", opp: "ml_intern", status: "shortlisted", daysAgo: 1 },
    { who: "dev", opp: "crop_challenge", status: "applied", daysAgo: 3 },
    { who: "lavanya", opp: "nlp_fellowship", status: "applied", daysAgo: 1 },
    { who: "priya", opp: "nlp_fellowship", status: "shortlisted", daysAgo: 0.5 },
    { who: "meher", opp: "edge_vision", status: "applied", daysAgo: 2 },
    // Meher placed but hasn't shared yet: signing in as her shows the "Share the win?" prompt.
    { who: "meher", opp: "winter_of_code", status: "selected", daysAgo: 6 },
    // Aman got the internship and shared it: a public win, a Home post and a badge.
    { who: "aman", opp: "de_intern", status: "selected", share: true, daysAgo: 12 },
    { who: "vikram", opp: "de_intern", status: "withdrawn", daysAgo: 40 },
  ];
  await db.insert(opportunityApplications).values(
    applications.map((a) => ({
      memberId: who(a.who),
      opportunityId: opp(a.opp),
      status: a.status,
      sharePublicly: !!a.share,
      createdAt: ago(a.daysAgo + 7),
      updatedAt: ago(a.daysAgo),
    })),
  );

  // What shareWin() would have created for Aman's shared win.
  await db.insert(announcements).values({
    kind: "win",
    audience: { kind: "all" },
    title: "Aman Gupta was selected for Data engineering intern",
    bodyMd: "Brightline Analytics · Internship. Found on the AIMS opportunities board. Go say congrats 🎉",
    ctaLabel: "See the opportunity",
    ctaUrl: `/opportunities/${opp("de_intern")}`,
    authorId: who("aman"),
    createdAt: ago(12),
  });
  await db.insert(memberBadges).values({
    memberId: who("aman"),
    badgeKey: "got_the_internship",
    message: "Data engineering intern · Brightline Analytics",
    awardedAt: ago(12),
  });

  await db.insert(opportunityReports).values([
    { opportunityId: opp("survey_scam"), memberId: who("sara"), reason: "spam" },
    { opportunityId: opp("survey_scam"), memberId: who("tanya"), reason: "spam" },
    { opportunityId: opp("ds_job"), memberId: who("aditi"), reason: "broken_link" },
  ]);

  console.log(`  ${POSTS.length} opportunities, ${saves.length} saves, ${applications.length} applications`);
  return keys;
}
