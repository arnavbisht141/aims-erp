import { STARTER_ROLES } from "../../src/server/authz/permissions";
import {
  memberEmails,
  memberInterests,
  memberLinks,
  memberRoles,
  members,
  memberSkills,
  roleDefinitions,
  badges,
} from "../../src/server/db/schema";
import { BADGE_CATALOG_DATA } from "../../src/server/services/badge-catalog";
import type { ScriptDb } from "../lib/db";

/**
 * Fictional cast (all @example.com). Grad years are relative to the academic year so the tiers stay
 * right whenever the seed runs: E = year the current academic year ends (rollover 1 Aug IST).
 */
function academicYearEnd(now = new Date()): number {
  const ist = new Date(now.getTime() + 5.5 * 3_600_000);
  return ist.getUTCMonth() + 1 >= 8 ? ist.getUTCFullYear() + 1 : ist.getUTCFullYear();
}

type Person = {
  key: string;
  name: string;
  year: 1 | 2 | 3 | 4 | 0; // 0 = alumni
  title?: string;
  bio: string;
  skills: string[];
  interests: string[];
  collab?: boolean;
  admin?: boolean;
  roles?: string[];
  onboarded?: boolean;
  links?: {
    platform: "github" | "linkedin" | "kaggle" | "leetcode" | "codeforces" | "portfolio";
    handle: string;
  }[];
};

const PEOPLE: Person[] = [
  {
    key: "arjun",
    name: "Arjun Nair",
    year: 1,
    bio: "First year, figuring out where ML meets music. Currently on week 3 of the Andrew Ng course.",
    skills: ["Python", "NumPy"],
    interests: ["Audio ML", "Deep Learning"],
    collab: true,
    links: [{ platform: "github", handle: "arjun-nair" }],
  },
  {
    key: "dev",
    name: "Dev Khanna",
    year: 2,
    title: "Co-head",
    bio: "Into tabular ML and Kaggle. Working through transformer papers one figure at a time.",
    skills: ["Python", "pandas", "XGBoost", "SQL", "PyTorch"],
    interests: ["Tabular ML", "Kaggle competitions"],
    collab: true,
    links: [
      { platform: "github", handle: "dev-khanna" },
      { platform: "kaggle", handle: "devkhanna" },
    ],
  },
  {
    key: "ananya",
    name: "Ananya Iyer",
    year: 3,
    title: "Vice President",
    bio: "Builds the society's sites and keeps the shared GPU box alive.",
    skills: ["TypeScript", "React", "Docker", "Linux", "PyTorch"],
    interests: ["MLOps", "Developer tooling"],
    links: [
      { platform: "github", handle: "ananya-iyer" },
      { platform: "linkedin", handle: "ananya-iyer" },
    ],
  },
  {
    key: "riya",
    name: "Riya Malhotra",
    year: 4,
    title: "Former President",
    bio: "Ran AIMS last year. Now mostly mentoring and pretending to write a thesis on responsible AI.",
    skills: ["Python", "Public speaking", "Event planning"],
    interests: ["Responsible AI", "Community building"],
    links: [{ platform: "linkedin", handle: "riya-malhotra" }],
  },
  {
    key: "meher",
    name: "Meher Gill",
    year: 1,
    bio: "Contest regular. Will happily explain segment trees on any whiteboard nearby.",
    skills: ["C++", "Algorithms"],
    interests: ["Competitive programming", "Optimisation"],
    roles: ["attendance_manager"],
    links: [{ platform: "codeforces", handle: "mehergill" }],
  },
  {
    key: "arnav",
    name: "Arnav Admin",
    year: 3,
    title: "Tech lead",
    bio: "Keeps the AIMS workspace running. Ping me if something breaks.",
    skills: ["TypeScript", "Next.js", "Postgres"],
    interests: ["Developer tooling", "Design systems"],
    admin: true,
    links: [{ platform: "github", handle: "arnav-admin" }],
  },
  { key: "nia", name: "Nia Joiner", year: 1, bio: "", skills: [], interests: [], onboarded: false },
  {
    key: "kabir",
    name: "Kabir Sethi",
    year: 0,
    title: "Alumni",
    bio: "ML engineer now. Back for the reading group whenever I can make it.",
    skills: ["PyTorch", "Transformers", "scikit-learn"],
    interests: ["NLP", "Model evaluation"],
    links: [{ platform: "linkedin", handle: "kabir-sethi" }],
  },
  {
    key: "sara",
    name: "Sara Khan",
    year: 1,
    bio: "Design-curious first year. Making slides prettier one workshop at a time.",
    skills: ["Figma", "Python"],
    interests: ["Computer vision", "Design"],
    collab: true,
  },
  {
    key: "ishaan",
    name: "Ishaan Verma",
    year: 1,
    bio: "Building a tiny RAG bot for my hostel's mess menu.",
    skills: ["Python", "LangChain"],
    interests: ["LLMs", "RAG"],
    collab: true,
  },
  {
    key: "tanya",
    name: "Tanya Bose",
    year: 1,
    bio: "Biology to ML pipeline. Loves anything with protein structures.",
    skills: ["Python", "R"],
    interests: ["Bioinformatics", "Research"],
  },
  {
    key: "rohan",
    name: "Rohan Das",
    year: 1,
    bio: "Game dev turned RL enthusiast.",
    skills: ["C#", "Unity", "Python"],
    interests: ["Reinforcement learning", "Games"],
    collab: true,
  },
  {
    key: "aditi",
    name: "Aditi Rao",
    year: 1,
    bio: "Kaggle notebooks at 2am.",
    skills: ["Python", "pandas"],
    interests: ["Data Science"],
  },
  {
    key: "kunal",
    name: "Kunal Mehta",
    year: 1,
    bio: "Web first, ML second, sleep third.",
    skills: ["JavaScript", "React"],
    interests: ["Web Development", "LLMs"],
    collab: true,
  },
  {
    key: "zoya",
    name: "Zoya Siddiqui",
    year: 1,
    bio: "Wants to understand attention, literally and figuratively.",
    skills: ["Python"],
    interests: ["NLP", "Linguistics"],
  },
  {
    key: "neel",
    name: "Neel Joshi",
    year: 2,
    title: "Co-head",
    bio: "CV person. Has opinions about data augmentation.",
    skills: ["PyTorch", "OpenCV", "Python"],
    interests: ["Computer vision", "Edge ML"],
    collab: true,
    links: [{ platform: "github", handle: "neel-joshi" }],
  },
  {
    key: "pooja",
    name: "Pooja Reddy",
    year: 2,
    title: "Co-head",
    bio: "Runs the beginner workshops. Patient with segfaults.",
    skills: ["C++", "Python", "Teaching"],
    interests: ["Education", "Competitive programming"],
  },
  {
    key: "vikram",
    name: "Vikram Singh",
    year: 2,
    title: "Co-head",
    bio: "Backend and infra. Dockerises everything.",
    skills: ["Go", "Docker", "Kubernetes", "FastAPI"],
    interests: ["MLOps", "Distributed systems"],
    collab: true,
  },
  {
    key: "isha",
    name: "Isha Kapoor",
    year: 2,
    title: "Co-head",
    bio: "Reels, posters, and the occasional diffusion model.",
    skills: ["Premiere Pro", "Figma", "Stable Diffusion"],
    interests: ["Generative AI", "Content"],
    roles: ["reel_manager"],
  },
  {
    key: "aman",
    name: "Aman Gupta",
    year: 2,
    title: "Co-head",
    bio: "LLM fine-tuning on a student budget.",
    skills: ["PyTorch", "Transformers", "LoRA"],
    interests: ["LLMs", "Efficient ML"],
    collab: true,
  },
  {
    key: "shruti",
    name: "Shruti Jain",
    year: 2,
    title: "Co-head",
    bio: "Stats nerd. Will ask about your confidence intervals.",
    skills: ["R", "Statistics", "Python"],
    interests: ["Causal inference", "Research"],
  },
  {
    key: "farhan",
    name: "Farhan Ali",
    year: 3,
    title: "General Secretary",
    bio: "Keeps the calendar honest and the GBMs short.",
    skills: ["Event planning", "Python", "Public speaking"],
    interests: ["Community building", "Policy"],
    roles: ["announcer"],
  },
  {
    key: "lavanya",
    name: "Lavanya Pillai",
    year: 3,
    title: "Research lead",
    bio: "Two workshop papers in. Happy to read your draft.",
    skills: ["PyTorch", "JAX", "LaTeX"],
    interests: ["Research", "Graph ML"],
    collab: true,
    links: [{ platform: "github", handle: "lavanya-p" }],
  },
  {
    key: "siddharth",
    name: "Siddharth Rao",
    year: 3,
    title: "Events lead",
    bio: "Hackathon logistics and pizza procurement.",
    skills: ["Operations", "Python"],
    interests: ["Hackathons", "Startups"],
    roles: ["event_organizer"],
  },
  {
    key: "mira",
    name: "Mira Chawla",
    year: 3,
    title: "Treasurer",
    bio: "Spreadsheets with feelings.",
    skills: ["Excel", "SQL", "Python"],
    interests: ["Fintech", "Data Science"],
  },
  {
    key: "omar",
    name: "Omar Sheikh",
    year: 4,
    title: "Honorable",
    bio: "Interning at a robotics startup. Mentoring the drone project.",
    skills: ["ROS", "C++", "Computer vision"],
    interests: ["Robotics", "Embedded ML"],
  },
  {
    key: "priya",
    name: "Priya Nambiar",
    year: 4,
    title: "Honorable",
    bio: "Final year, research track. Ask me about grad school apps.",
    skills: ["PyTorch", "Research writing"],
    interests: ["Research", "Healthcare ML"],
  },
  {
    key: "yash",
    name: "Yash Malik",
    year: 0,
    title: "Alumni",
    bio: "Data scientist. Posts internships when I hear about them.",
    skills: ["Python", "SQL", "Airflow"],
    interests: ["Data engineering"],
  },
];

export type SeedCast = {
  id: Record<string, string>;
  byYear: Record<0 | 1 | 2 | 3 | 4, string[]>;
  all: string[];
};

export async function seedBase(db: ScriptDb): Promise<SeedCast> {
  await db
    .insert(roleDefinitions)
    .values(STARTER_ROLES.map((r) => ({ ...r, isSystem: true })))
    .onConflictDoNothing();
  await db
    .insert(badges)
    .values(BADGE_CATALOG_DATA.map((b) => ({ ...b, rule: b.rule as Record<string, unknown> | null })))
    .onConflictDoNothing();

  const E = academicYearEnd();
  const cast: SeedCast = { id: {}, byYear: { 0: [], 1: [], 2: [], 3: [], 4: [] }, all: [] };
  let roll = 100;
  for (const p of PEOPLE) {
    const gradYear = p.year === 0 ? E - 1 : E + (4 - p.year);
    const email = `${p.name.toLowerCase().replace(/[^a-z]+/g, ".")}@example.com`;
    const [m] = await db
      .insert(members)
      .values({
        name: p.name,
        bio: p.bio || null,
        gradYear,
        title: p.title ?? null,
        status: p.year === 0 ? "alumni" : "active",
        isTechAdmin: !!p.admin,
        openToCollab: !!p.collab,
        onboardedAt: p.onboarded === false ? null : new Date(),
        rollNo: p.year === 0 ? null : `2K${String(gradYear - 4).slice(2)}/CO/${roll++}`,
      })
      .returning({ id: members.id });
    const id = m!.id;
    cast.id[p.key] = id;
    cast.byYear[p.year].push(id);
    cast.all.push(id);
    await db.insert(memberEmails).values({ memberId: id, email, isPrimary: true });
    if (p.skills.length)
      await db.insert(memberSkills).values(p.skills.map((label) => ({ memberId: id, label })));
    if (p.interests.length)
      await db.insert(memberInterests).values(p.interests.map((label) => ({ memberId: id, label })));
    for (const l of p.links ?? []) {
      const base = {
        github: "https://github.com/",
        linkedin: "https://www.linkedin.com/in/",
        kaggle: "https://www.kaggle.com/",
        leetcode: "https://leetcode.com/u/",
        codeforces: "https://codeforces.com/profile/",
        portfolio: "https://",
      }[l.platform];
      await db.insert(memberLinks).values({ memberId: id, platform: l.platform, url: `${base}${l.handle}` });
    }
    for (const role of p.roles ?? []) await db.insert(memberRoles).values({ memberId: id, roleKey: role });
  }
  console.log(`  ${PEOPLE.length} members`);
  return cast;
}
