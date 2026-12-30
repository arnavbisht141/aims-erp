import {
  announcements,
  collabInterests,
  collabPosts,
  joinRequests,
  memberBadges,
  projectLinks,
  projectMembers,
  projectMilestones,
  projectRoles,
  projects,
  projectTags,
  projectUpdates,
} from "../../src/server/db/schema";
import type { ScriptDb } from "../lib/db";
import type { SeedCast } from "./base";

/**
 * Fictional projects, showcase and collab board (docs/modules/03). Times are relative to when the
 * seed runs, so "3 days ago" stays true. The first project returned has a team: the meets seed uses
 * it for a project-team meet. Opportunities are seeded after this, so no collab post links one.
 */

const DAY = 86_400_000;

type Key = string;
type SeedProject = {
  slug: string;
  title: string;
  tagline: string;
  description: string;
  kind: "independent" | "assigned" | "research";
  status: "proposed" | "rejected" | "active" | "paused" | "completed";
  proposer?: Key;
  approver?: Key;
  createdDaysAgo: number;
  /** Last edit; drives the "quiet for a while" hint together with updates and milestones. */
  touchedDaysAgo: number;
  completedDaysAgo?: number;
  rejectionReason?: string;
  showcaseSummary?: string;
  outcome?: string;
  shareWin?: boolean;
  tags: string[];
  links?: { kind: string; url: string; label?: string }[];
  team: { key: Key; role: "lead" | "member" | "mentor"; title?: string; joinedDaysAgo?: number }[];
  roles?: { title: string; skills: string[]; slots: number; status?: "open" | "filled" | "closed" }[];
  milestones?: { title: string; dueInDays?: number; doneDaysAgo?: number }[];
  updates?: { by: Key; daysAgo: number; body: string }[];
  requests?: { by: Key; role: string; message?: string; daysAgo: number }[];
};

const PROJECTS: SeedProject[] = [
  {
    slug: "mess-menu-rag-bot",
    title: "Mess menu RAG bot",
    tagline: "Ask the mess menu anything, on Telegram",
    description:
      "A Telegram bot that answers questions about the hostel mess menu: what's for dinner, which days have paneer, whether Sunday's biryani is veg.\n\nIt reads the weekly menu PDF, chunks it by day and meal, and answers with a citation to the exact menu row so it can't invent dishes.",
    kind: "independent",
    status: "active",
    proposer: "ishaan",
    approver: "ananya",
    createdDaysAgo: 48,
    touchedDaysAgo: 3,
    tags: ["LLMs", "RAG", "Telegram"],
    links: [
      { kind: "repo", url: "https://github.com/example/mess-menu-bot" },
      { kind: "demo", url: "https://example.com/mess-bot", label: "Try the bot" },
    ],
    team: [
      { key: "ishaan", role: "lead", joinedDaysAgo: 48 },
      { key: "kunal", role: "member", title: "Frontend", joinedDaysAgo: 40 },
      { key: "arjun", role: "member", title: "Evaluation", joinedDaysAgo: 30 },
      { key: "riya", role: "mentor", joinedDaysAgo: 41 },
    ],
    roles: [
      { title: "Backend dev", skills: ["Python", "FastAPI"], slots: 1 },
      { title: "Designer", skills: ["Figma"], slots: 1 },
    ],
    milestones: [
      { title: "Parse the weekly menu PDF", doneDaysAgo: 33 },
      { title: "Answer with a citation to the menu row", doneDaysAgo: 11 },
      { title: "Understand questions in Hinglish", dueInDays: 9 },
      { title: "Launch in two hostels", dueInDays: 30 },
    ],
    updates: [
      {
        by: "ishaan",
        daysAgo: 3,
        body: "Retrieval works on six weeks of menus. It invented paneer twice; citing the menu row fixed that.",
      },
      {
        by: "kunal",
        daysAgo: 9,
        body: "The bot is live in our test group. 31 people asked about Sunday's biryani within an hour.",
      },
      {
        by: "arjun",
        daysAgo: 16,
        body: "Wrote 60 test questions with expected answers. We get 52 right; the misses are all about 'tomorrow'.",
      },
    ],
    requests: [
      {
        by: "sara",
        role: "Designer",
        message:
          "I made the posters for the last two workshops. Happy to design the bot's avatar and onboarding cards.",
        daysAgo: 1,
      },
    ],
  },
  {
    slug: "crop-health-drone",
    title: "Crop health drone",
    tagline: "Spot leaf disease from the air, on a Jetson",
    description:
      "A small drone flies over a field, a classifier running on a Jetson Nano flags patches that look diseased, and the farmer gets a map.\n\nWe're testing on the campus lawns and a partner farm near Bawana.",
    kind: "research",
    status: "active",
    proposer: "neel",
    approver: "ananya",
    createdDaysAgo: 70,
    touchedDaysAgo: 5,
    tags: ["Computer vision", "Drones", "Edge ML"],
    links: [{ kind: "repo", url: "https://github.com/example/crop-drone" }],
    team: [
      { key: "neel", role: "lead", joinedDaysAgo: 70 },
      { key: "rohan", role: "member", title: "Simulation", joinedDaysAgo: 55 },
      { key: "aditi", role: "member", title: "Data", joinedDaysAgo: 50 },
      { key: "omar", role: "mentor", joinedDaysAgo: 60 },
    ],
    roles: [{ title: "Embedded dev", skills: ["C++", "ROS"], slots: 1 }],
    milestones: [
      { title: "First survey flight over the campus lawn", doneDaysAgo: 30 },
      { title: "Train the disease classifier", doneDaysAgo: 12 },
      { title: "Run at 10 fps on the Jetson", dueInDays: 14 },
    ],
    updates: [
      {
        by: "neel",
        daysAgo: 5,
        body: "Quantised the model to INT8. 7 fps on the Jetson so far, so we're close.",
      },
      {
        by: "aditi",
        daysAgo: 13,
        body: "Labelled 1,400 leaf crops from the farm visit. Class balance is rough: mostly healthy.",
      },
    ],
  },
  {
    slug: "kaggle-playground-squad",
    title: "Kaggle Playground squad",
    tagline: "A monthly Kaggle team for people learning tabular ML",
    description:
      "We enter every Kaggle Playground competition as a team, share notebooks, and do a 20-minute retro after each one.",
    kind: "independent",
    status: "active",
    proposer: "dev",
    approver: "arnav",
    createdDaysAgo: 120,
    touchedDaysAgo: 2,
    tags: ["Kaggle", "Tabular ML"],
    team: [
      { key: "dev", role: "lead", joinedDaysAgo: 120 },
      { key: "shruti", role: "member", title: "Stats", joinedDaysAgo: 100 },
      { key: "tanya", role: "member", title: "Features", joinedDaysAgo: 45 },
    ],
    roles: [{ title: "Feature engineer", skills: ["pandas", "XGBoost"], slots: 2 }],
    milestones: [{ title: "Top 10% in a Playground competition", doneDaysAgo: 2 }],
    updates: [
      { by: "dev", daysAgo: 2, body: "Top 8% in the December Playground. Next month we try stacking." },
    ],
  },
  {
    slug: "aims-website-v3",
    title: "AIMS website v3",
    tagline: "The society's public site, rebuilt",
    description: "A council-assigned rebuild of the public website: events, the showcase, and how to join.",
    kind: "assigned",
    status: "active",
    approver: "ananya",
    createdDaysAgo: 60,
    touchedDaysAgo: 34,
    tags: ["Next.js", "Design"],
    links: [{ kind: "design", url: "https://example.com/figma/aims-site", label: "Figma file" }],
    team: [
      { key: "ananya", role: "lead", joinedDaysAgo: 60 },
      { key: "vikram", role: "member", title: "Infra", joinedDaysAgo: 60 },
      { key: "isha", role: "member", title: "Design", joinedDaysAgo: 60 },
    ],
    roles: [{ title: "Frontend dev", skills: ["React", "TypeScript"], slots: 1 }],
    milestones: [
      { title: "Sitemap and wireframes", doneDaysAgo: 40 },
      { title: "Events page", dueInDays: -5 },
    ],
    updates: [{ by: "isha", daysAgo: 34, body: "Wireframes are in the Figma file. Comments welcome." }],
  },
  {
    slug: "sign-language-glove",
    title: "Sign language glove",
    tagline: "Flex sensors and a tiny model that reads finger spelling",
    description:
      "A glove with flex sensors streams to a microcontroller that recognises ISL finger spelling. On hold until the sensors arrive.",
    kind: "independent",
    status: "paused",
    proposer: "aman",
    approver: "ananya",
    createdDaysAgo: 90,
    touchedDaysAgo: 25,
    tags: ["Edge ML", "Accessibility"],
    team: [
      { key: "aman", role: "lead", joinedDaysAgo: 90 },
      { key: "zoya", role: "member", title: "Data collection", joinedDaysAgo: 80 },
    ],
    updates: [
      {
        by: "aman",
        daysAgo: 25,
        body: "Pausing until the new flex sensors arrive. The old ones drift after ten minutes.",
      },
    ],
  },
  {
    slug: "meet-attendance-parser",
    title: "Meet attendance parser",
    tagline: "Google Meet report in, attendance marked",
    description:
      "Reads a Google Meet attendance report, matches names to members, and marks attendance in one tap.",
    kind: "assigned",
    status: "completed",
    approver: "ananya",
    createdDaysAgo: 150,
    touchedDaysAgo: 40,
    completedDaysAgo: 40,
    showcaseSummary:
      "Turns a Google Meet attendance report into marked attendance in one tap. The council stopped copying names into a spreadsheet.",
    outcome: "Used for every GBM since August. Saves about 40 minutes a meet.",
    tags: ["TypeScript", "Automation"],
    links: [{ kind: "repo", url: "https://github.com/example/meet-attendance" }],
    team: [
      { key: "arnav", role: "lead", joinedDaysAgo: 150 },
      { key: "vikram", role: "member", title: "Backend", joinedDaysAgo: 140 },
      { key: "meher", role: "member", title: "Name matching", joinedDaysAgo: 100 },
    ],
  },
  {
    slug: "hindi-news-summariser",
    title: "Hindi news summariser",
    tagline: "Two-line summaries of Hindi news, from a small fine-tuned model",
    description: "We fine-tuned a small mT5 model on Hindi news with LoRA, on a single borrowed GPU.",
    kind: "research",
    status: "completed",
    proposer: "lavanya",
    approver: "riya",
    createdDaysAgo: 200,
    touchedDaysAgo: 75,
    completedDaysAgo: 75,
    showcaseSummary:
      "A small mT5 model fine-tuned to summarise Hindi news in two lines. It beats the baseline by 3 ROUGE-L points.",
    outcome: "Workshop paper accepted at a regional NLP venue.",
    shareWin: true,
    tags: ["NLP", "LoRA", "Research"],
    links: [
      { kind: "paper", url: "https://example.com/papers/hindi-summariser" },
      { kind: "repo", url: "https://github.com/example/hindi-summariser" },
    ],
    team: [
      { key: "lavanya", role: "lead", joinedDaysAgo: 200 },
      { key: "aman", role: "member", title: "Fine-tuning", joinedDaysAgo: 190 },
      { key: "zoya", role: "member", title: "Annotation", joinedDaysAgo: 120 },
      { key: "priya", role: "mentor", joinedDaysAgo: 180 },
    ],
  },
  {
    slug: "canteen-crowd-counter",
    title: "Canteen crowd counter",
    tagline: "How long is the canteen queue right now?",
    description:
      "A camera at the canteen door counts people going in and out and posts the queue length to a web page.",
    kind: "independent",
    status: "completed",
    proposer: "neel",
    approver: "riya",
    createdDaysAgo: 210,
    touchedDaysAgo: 120,
    completedDaysAgo: 120,
    showcaseSummary:
      "A camera at the canteen door counts people and posts the queue length to a web page, updated every 30 seconds.",
    outcome: "1,200 views in the first week of exams.",
    tags: ["Computer vision", "OpenCV"],
    links: [{ kind: "demo", url: "https://example.com/canteen-queue" }],
    team: [
      { key: "neel", role: "lead", joinedDaysAgo: 210 },
      { key: "rohan", role: "member", title: "Backend", joinedDaysAgo: 200 },
      { key: "sara", role: "member", title: "Design", joinedDaysAgo: 150 },
    ],
  },
  {
    slug: "rl-fest-game-agent",
    title: "RL agent for the fest game",
    tagline: "An agent that plays our Unity fest game, so visitors can race it",
    description:
      "Train a PPO agent on the kart game we built for the fest, then let visitors race it at the stall.",
    kind: "independent",
    status: "proposed",
    proposer: "rohan",
    createdDaysAgo: 2,
    touchedDaysAgo: 2,
    tags: ["Reinforcement learning", "Unity"],
    team: [{ key: "rohan", role: "lead", joinedDaysAgo: 2 }],
    roles: [{ title: "Game dev", skills: ["Unity", "C#"], slots: 1 }],
  },
  {
    slug: "lost-and-found-board",
    title: "Lost and found board",
    tagline: "Photo in, matching lost item out",
    description: "Post a photo of something you found; image search matches it against lost-item posts.",
    kind: "independent",
    status: "proposed",
    proposer: "kunal",
    createdDaysAgo: 5,
    touchedDaysAgo: 5,
    tags: ["Computer vision", "Web"],
    team: [{ key: "kunal", role: "lead", joinedDaysAgo: 5 }],
  },
  {
    slug: "exam-question-predictor",
    title: "Exam question predictor",
    tagline: "Guess this semester's questions from past papers",
    description: "Train a model on ten years of past papers to predict likely questions.",
    kind: "independent",
    status: "rejected",
    proposer: "tanya",
    createdDaysAgo: 20,
    touchedDaysAgo: 18,
    rejectionReason:
      "We'd rather not build something that looks like leaking papers. Pitch it as a revision planner built from the syllabus instead?",
    tags: ["NLP"],
    team: [{ key: "tanya", role: "lead", joinedDaysAgo: 20 }],
  },
];

type SeedPost = {
  by: Key;
  kind: "teammates_for_project" | "research_partner" | "hackathon_team" | "study_buddy" | "other";
  title: string;
  body: string;
  skills: string[];
  commitment?: string;
  project?: string;
  postedDaysAgo: number;
  status?: "open" | "closed";
  interests?: { by: Key; note?: string; daysAgo: number }[];
};

const POSTS: SeedPost[] = [
  {
    by: "ishaan",
    kind: "teammates_for_project",
    title: "Backend dev for the mess menu bot",
    body: "We need someone to move the bot off my laptop: a small FastAPI service, a queue for the PDF parsing, and a deploy.",
    skills: ["Python", "FastAPI", "Docker"],
    commitment: "4–5 hrs a week",
    project: "mess-menu-rag-bot",
    postedDaysAgo: 7,
    interests: [
      { by: "vikram", note: "I can set up the FastAPI service and Dockerise it this weekend.", daysAgo: 6 },
      { by: "dev", daysAgo: 4 },
    ],
  },
  {
    by: "aman",
    kind: "research_partner",
    title: "Partner for LoRA fine-tuning experiments",
    body: "Comparing LoRA ranks on small Indic models. Looking for someone to run the evals with me and co-write a short report.",
    skills: ["PyTorch", "Transformers", "LoRA"],
    commitment: "6 hrs a week for a month",
    postedDaysAgo: 10,
    interests: [{ by: "lavanya", note: "Happy to help with the eval design.", daysAgo: 9 }],
  },
  {
    by: "rohan",
    kind: "hackathon_team",
    title: "Team for the inter-college hackathon",
    body: "Thinking of a game that teaches kids about recycling. Need a designer and someone comfortable with Python backends.",
    skills: ["Unity", "Python", "Figma"],
    commitment: "The hackathon weekend and two prep calls",
    postedDaysAgo: 3,
    interests: [
      { by: "sara", note: "I can do the art and UI.", daysAgo: 2 },
      { by: "kunal", daysAgo: 1 },
    ],
  },
  {
    by: "zoya",
    kind: "study_buddy",
    title: "Study buddy for the CS224N lectures",
    body: "Two lectures a week plus the assignments. Let's keep each other honest.",
    skills: ["NLP", "Python"],
    commitment: "2 lectures a week",
    postedDaysAgo: 12,
  },
  {
    by: "meher",
    kind: "other",
    title: "Practice partner for Codeforces rounds",
    body: "Virtual contests on weekends, then we upsolve together.",
    skills: ["C++", "Algorithms"],
    commitment: "Weekends",
    postedDaysAgo: 15,
  },
  {
    by: "tanya",
    kind: "research_partner",
    title: "Reading partner for protein-folding papers",
    body: "Working through the AlphaFold papers. Biology background not needed.",
    skills: ["Bioinformatics", "PyTorch"],
    postedDaysAgo: 36,
  },
  {
    by: "kunal",
    kind: "other",
    title: "Designer for my portfolio site",
    body: "Found someone, thanks all!",
    skills: ["Figma"],
    postedDaysAgo: 20,
    status: "closed",
  },
];

/** YYYY-MM-DD in IST, `days` from now (negative = past). */
function istDate(now: Date, days: number): string {
  return new Date(now.getTime() + days * DAY + 5.5 * 3_600_000).toISOString().slice(0, 10);
}

export async function seedProjects(db: ScriptDb, cast: SeedCast): Promise<Record<string, string>> {
  const now = new Date();
  const ago = (days: number) => new Date(now.getTime() - days * DAY);
  const id = (key: Key) => {
    const v = cast.id[key];
    if (!v) throw new Error(`Seed cast has no "${key}"`);
    return v;
  };
  const out: Record<string, string> = {};
  const badges: { memberId: string; badgeKey: string; message: string; awardedAt: Date }[] = [];

  for (const p of PROJECTS) {
    const approved = p.status !== "proposed" && p.status !== "rejected";
    const [row] = await db
      .insert(projects)
      .values({
        slug: p.slug,
        title: p.title,
        tagline: p.tagline,
        descriptionMd: p.description,
        kind: p.kind,
        status: p.status,
        proposedBy: p.proposer ? id(p.proposer) : null,
        approvedBy: approved && p.approver ? id(p.approver) : null,
        approvedAt: approved ? ago(p.createdDaysAgo - 1) : null,
        startedAt: approved ? ago(p.createdDaysAgo - 1) : null,
        completedAt: p.completedDaysAgo !== undefined ? ago(p.completedDaysAgo) : null,
        rejectionReason: p.rejectionReason ?? null,
        showcaseSummary: p.showcaseSummary ?? null,
        outcome: p.outcome ?? null,
        createdAt: ago(p.createdDaysAgo),
        updatedAt: ago(p.touchedDaysAgo),
      })
      .returning({ id: projects.id });
    const projectId = row!.id;
    if (approved) out[p.slug] = projectId;

    await db.insert(projectMembers).values(
      p.team.map((m) => ({
        projectId,
        memberId: id(m.key),
        role: m.role,
        roleTitle: m.title ?? null,
        joinedAt: ago(m.joinedDaysAgo ?? p.createdDaysAgo),
      })),
    );
    if (p.tags.length) await db.insert(projectTags).values(p.tags.map((label) => ({ projectId, label })));
    if (p.links?.length) {
      await db.insert(projectLinks).values(
        p.links.map((l, i) => ({
          projectId,
          kind: l.kind,
          url: l.url,
          label: l.label ?? null,
          createdAt: new Date(ago(p.createdDaysAgo).getTime() + i),
        })),
      );
    }

    const roleIds = new Map<string, string>();
    for (const [i, r] of (p.roles ?? []).entries()) {
      const [role] = await db
        .insert(projectRoles)
        .values({
          projectId,
          title: r.title,
          skills: r.skills,
          slots: r.slots,
          status: r.status ?? "open",
          createdAt: new Date(ago(p.createdDaysAgo).getTime() + i),
        })
        .returning({ id: projectRoles.id });
      roleIds.set(r.title, role!.id);
    }
    for (const r of p.requests ?? []) {
      await db.insert(joinRequests).values({
        projectId,
        projectRoleId: roleIds.get(r.role) ?? null,
        memberId: id(r.by),
        message: r.message ?? null,
        createdAt: ago(r.daysAgo),
      });
    }
    if (p.milestones?.length) {
      await db.insert(projectMilestones).values(
        p.milestones.map((m) => ({
          projectId,
          title: m.title,
          dueDate: m.dueInDays !== undefined ? istDate(now, m.dueInDays) : null,
          doneAt: m.doneDaysAgo !== undefined ? ago(m.doneDaysAgo) : null,
        })),
      );
    }
    if (p.updates?.length) {
      await db.insert(projectUpdates).values(
        p.updates.map((u) => ({
          projectId,
          authorId: id(u.by),
          bodyMd: u.body,
          createdAt: ago(u.daysAgo),
        })),
      );
    }

    // Shipped projects carry what completeProject would have done: badges and, with consent, a win post.
    if (p.status === "completed" && p.completedDaysAgo !== undefined) {
      const at = ago(p.completedDaysAgo);
      for (const m of p.team) {
        badges.push(
          m.role === "mentor"
            ? {
                memberId: id(m.key),
                badgeKey: "mentor",
                message: `Mentored “${p.title}” to the finish.`,
                awardedAt: at,
              }
            : {
                memberId: id(m.key),
                badgeKey: "shipped_it",
                message: `Shipped “${p.title}”.`,
                awardedAt: at,
              },
        );
      }
      if (p.shareWin) {
        const lead = p.team.find((m) => m.role === "lead");
        await db.insert(announcements).values({
          title: `Shipped: ${p.title} 🚀`,
          bodyMd: p.showcaseSummary ?? "",
          kind: "win",
          audience: { kind: "all" },
          ctaLabel: "See the project",
          ctaUrl: `/projects/${p.slug}`,
          authorId: lead ? id(lead.key) : null,
          createdAt: at,
          updatedAt: at,
        });
      }
    }
  }
  if (badges.length) await db.insert(memberBadges).values(badges).onConflictDoNothing();

  for (const post of POSTS) {
    const postedAt = ago(post.postedDaysAgo);
    const [row] = await db
      .insert(collabPosts)
      .values({
        authorId: id(post.by),
        kind: post.kind,
        title: post.title,
        body: post.body,
        skills: post.skills,
        commitment: post.commitment ?? null,
        projectId: post.project ? (out[post.project] ?? null) : null,
        status: post.status ?? "open",
        // 30 days from posting; the protein-folding post is past that, so it shows as expired.
        expiresAt: new Date(postedAt.getTime() + 30 * DAY),
        createdAt: postedAt,
        updatedAt: postedAt,
      })
      .returning({ id: collabPosts.id });
    for (const i of post.interests ?? []) {
      await db
        .insert(collabInterests)
        .values({ postId: row!.id, memberId: id(i.by), note: i.note ?? null, createdAt: ago(i.daysAgo) });
    }
  }

  console.log(`  ${PROJECTS.length} projects, ${POSTS.length} collab posts`);
  return out;
}
