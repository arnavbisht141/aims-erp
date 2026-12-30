import { learningItems, resourceBookmarks, resources } from "../../src/server/db/schema";
import type { ScriptDb } from "../lib/db";
import type { SeedCast } from "./base";

const DAY = 86_400_000;
const ago = (days: number) => new Date(Date.now() - days * DAY);
/** IST calendar date `days` from now, as a `date` column value (YYYY-MM-DD). */
const istDate = (days: number) =>
  new Date(Date.now() + days * DAY + 5.5 * 3_600_000).toISOString().slice(0, 10);

type ResourceSeed = {
  key: string;
  by: string;
  title: string;
  url: string;
  type: (typeof resources.$inferInsert)["type"];
  topic: string;
  siteName: string;
  description: string;
  note?: string;
  daysAgo: number;
};

/** Published, at least two per default topic (src/lib/settings.ts), all real public learning material. */
const LIBRARY: ResourceSeed[] = [
  {
    key: "ml_specialization",
    by: "dev",
    title: "Machine Learning Specialization",
    url: "https://www.coursera.org/specializations/machine-learning-introduction",
    type: "course",
    topic: "Machine Learning",
    siteName: "Coursera",
    description: "The standard first course. Do the optional labs; that's where it clicks.",
    daysAgo: 60,
  },
  {
    key: "ml_crash_course",
    by: "neel",
    title: "Machine Learning Crash Course",
    url: "https://developers.google.com/machine-learning/crash-course",
    type: "course",
    topic: "Machine Learning",
    siteName: "Google for Developers",
    description: "Short, interactive modules. Good if you want the ideas before the maths.",
    daysAgo: 52,
  },
  {
    key: "attention_paper",
    by: "lavanya",
    title: "Attention Is All You Need",
    url: "https://arxiv.org/abs/1706.03762",
    type: "paper",
    topic: "Deep Learning",
    siteName: "arXiv",
    description: "The transformer paper. Read it after the Zero to Hero GPT video, not before.",
    daysAgo: 48,
  },
  {
    key: "zero_to_hero",
    by: "aman",
    title: "Neural Networks: Zero to Hero",
    url: "https://karpathy.ai/zero-to-hero.html",
    type: "video",
    topic: "Deep Learning",
    siteName: "karpathy.ai",
    description: "Build backprop, then a small GPT, from scratch. Code along, don't just watch.",
    daysAgo: 45,
  },
  {
    key: "d2l",
    by: "lavanya",
    title: "Dive into Deep Learning",
    url: "https://d2l.ai",
    type: "course",
    topic: "Deep Learning",
    siteName: "d2l.ai",
    description: "Free interactive book with runnable notebooks for every chapter.",
    daysAgo: 30,
  },
  {
    key: "python_tutorial",
    by: "pooja",
    title: "The Python Tutorial",
    url: "https://docs.python.org/3/tutorial/",
    type: "documentation",
    topic: "Python",
    siteName: "Python documentation",
    description: "Chapters 3 to 9 are all you need before the ML course.",
    daysAgo: 58,
  },
  {
    key: "numpy_basics",
    by: "pooja",
    title: "NumPy: the absolute basics for beginners",
    url: "https://numpy.org/doc/stable/user/absolute_beginners.html",
    type: "documentation",
    topic: "Python",
    siteName: "NumPy",
    description: "Arrays, shapes and broadcasting, explained gently.",
    daysAgo: 41,
  },
  {
    key: "mdn_learn",
    by: "kunal",
    title: "Learn web development",
    url: "https://developer.mozilla.org/en-US/docs/Learn",
    type: "documentation",
    topic: "Web Development",
    siteName: "MDN Web Docs",
    description: "HTML, CSS and JavaScript from zero, without a framework in the way.",
    daysAgo: 38,
  },
  {
    key: "nextjs_learn",
    by: "ananya",
    title: "Next.js Learn course",
    url: "https://nextjs.org/learn",
    type: "course",
    topic: "Web Development",
    siteName: "Next.js",
    description: "Builds a full dashboard app. What the society sites are made with.",
    daysAgo: 20,
  },
  {
    key: "cp_algorithms",
    by: "meher",
    title: "Algorithms for Competitive Programming",
    url: "https://cp-algorithms.com",
    type: "documentation",
    topic: "Competitive Programming",
    siteName: "cp-algorithms",
    description: "Reference for every classic algorithm, with proofs and code.",
    daysAgo: 35,
  },
  {
    key: "usaco_guide",
    by: "pooja",
    title: "USACO Guide",
    url: "https://usaco.guide",
    type: "course",
    topic: "Competitive Programming",
    siteName: "USACO Guide",
    description: "A structured path from Bronze to Platinum. Start at Bronze even if it feels easy.",
    daysAgo: 27,
  },
  {
    key: "how_to_read",
    by: "priya",
    title: "How to Read a Paper",
    url: "https://web.stanford.edu/class/ee384m/Handouts/HowtoReadPaper.pdf",
    type: "paper",
    topic: "Research",
    siteName: "Stanford University",
    description: "The three-pass method. Two pages, and it changes how you read everything else.",
    daysAgo: 33,
  },
  {
    key: "connected_papers",
    by: "lavanya",
    title: "Connected Papers",
    url: "https://www.connectedpapers.com",
    type: "tool",
    topic: "Research",
    siteName: "Connected Papers",
    description: "Paste one paper, get a graph of related work. Great for a literature review.",
    daysAgo: 15,
  },
  {
    key: "kaggle_pandas",
    by: "shruti",
    title: "Kaggle Learn: Pandas",
    url: "https://www.kaggle.com/learn/pandas",
    type: "course",
    topic: "Data Science",
    siteName: "Kaggle",
    description: "Four hours of short exercises. The fastest way to get comfortable with DataFrames.",
    daysAgo: 25,
  },
  {
    key: "pdsh",
    by: "mira",
    title: "Python Data Science Handbook",
    url: "https://jakevdp.github.io/PythonDataScienceHandbook/",
    type: "blog",
    topic: "Data Science",
    siteName: "jakevdp.github.io",
    description: "The whole book, free online. The NumPy and pandas chapters are gold.",
    daysAgo: 22,
  },
  {
    key: "made_with_ml",
    by: "vikram",
    title: "Made With ML",
    url: "https://madewithml.com",
    type: "course",
    topic: "MLOps",
    siteName: "Made With ML",
    description: "Taking a model from notebook to production, step by step.",
    daysAgo: 18,
  },
  {
    key: "wandb_docs",
    by: "ananya",
    title: "Weights & Biases quickstart",
    url: "https://docs.wandb.ai/quickstart",
    type: "documentation",
    topic: "MLOps",
    siteName: "Weights & Biases",
    description: "Experiment tracking in ten lines. We use it on the shared GPU box.",
    note: "Ask Ananya for the team workspace invite.",
    daysAgo: 10,
  },
];

/** Waiting in the review queue. */
const PENDING: ResourceSeed[] = [
  {
    key: "fastai",
    by: "arjun",
    title: "Practical Deep Learning for Coders",
    url: "https://course.fast.ai",
    type: "course",
    topic: "Deep Learning",
    siteName: "fast.ai",
    description: "Top-down, code-first. A friend swears by it.",
    daysAgo: 2,
  },
  {
    key: "feature_viz",
    by: "sara",
    title: "Feature Visualization",
    url: "https://distill.pub/2017/feature-visualization/",
    type: "blog",
    topic: "Research",
    siteName: "Distill",
    description: "Beautiful explainer on what CNN neurons respond to.",
    note: "Maybe for the interpretability reading group?",
    daysAgo: 1,
  },
  {
    key: "statquest",
    by: "ishaan",
    title: "StatQuest with Josh Starmer",
    url: "https://www.youtube.com/@statquest",
    type: "video",
    topic: "Machine Learning",
    siteName: "YouTube",
    description: "Explains every ML algorithm with silly songs. Somehow it works.",
    daysAgo: 0.3,
  },
];

const DECLINED: ResourceSeed & { reason: string; reviewer: string } = {
  key: "get_rich_ai",
  by: "kunal",
  title: "Top 10 AI tools to get rich in 2027",
  url: "https://example.com/blog/top-10-ai-tools",
  type: "blog",
  topic: "Machine Learning",
  siteName: "example.com",
  description: "Lots of tools in one list.",
  daysAgo: 9,
  reason: "Mostly ads and affiliate links. A hands-on tutorial would be a better fit for the library.",
  reviewer: "ananya",
};

type Status = (typeof learningItems.$inferInsert)["status"];

/** Per 1st year: status on each assignment (key → status) and when they last touched their list. */
const PROGRESS: Record<string, { statuses: Record<string, Status>; lastActiveDaysAgo: number }> = {
  arjun: {
    statuses: {
      ml_specialization: "in_progress",
      python_tutorial: "completed",
      kaggle_pandas: "not_started",
    },
    lastActiveDaysAgo: 1,
  },
  meher: { statuses: { ml_specialization: "completed", python_tutorial: "completed" }, lastActiveDaysAgo: 3 },
  sara: {
    statuses: { ml_specialization: "not_started", python_tutorial: "in_progress" },
    lastActiveDaysAgo: 4,
  },
  ishaan: {
    statuses: { ml_specialization: "in_progress", python_tutorial: "completed" },
    lastActiveDaysAgo: 2,
  },
  tanya: {
    statuses: { ml_specialization: "in_progress", python_tutorial: "completed", kaggle_pandas: "completed" },
    lastActiveDaysAgo: 5,
  },
  rohan: {
    statuses: { ml_specialization: "not_started", python_tutorial: "not_started" },
    lastActiveDaysAgo: 20,
  },
  aditi: {
    statuses: { ml_specialization: "completed", python_tutorial: "completed", kaggle_pandas: "in_progress" },
    lastActiveDaysAgo: 1,
  },
  kunal: {
    statuses: { ml_specialization: "not_started", python_tutorial: "in_progress" },
    lastActiveDaysAgo: 16,
  },
  zoya: {
    statuses: { ml_specialization: "not_started", python_tutorial: "in_progress" },
    lastActiveDaysAgo: 6,
  },
  nia: {
    statuses: { ml_specialization: "not_started", python_tutorial: "not_started" },
    lastActiveDaysAgo: 24,
  },
};

/** Who assigned what, and when it's due (days from now). */
const ASSIGNMENTS: Record<string, { by: string; dueIn: number | null; daysAgo: number }> = {
  ml_specialization: { by: "dev", dueIn: 21, daysAgo: 24 },
  python_tutorial: { by: "pooja", dueIn: 5, daysAgo: 24 },
  kaggle_pandas: { by: "shruti", dueIn: null, daysAgo: 12 },
};

/** Standalone items a co-head added for one person. */
const ITEMS: {
  who: string;
  by: string;
  title: string;
  dueIn: number | null;
  status: Status;
  daysAgo: number;
}[] = [
  { who: "arjun", by: "dev", title: "Finish the week 3 quiz", dueIn: 2, status: "in_progress", daysAgo: 6 },
  {
    who: "arjun",
    by: "dev",
    title: "Push your first notebook to GitHub",
    dueIn: null,
    status: "completed",
    daysAgo: 14,
  },
  {
    who: "sara",
    by: "pooja",
    title: "Redo the NumPy broadcasting exercises",
    dueIn: -2,
    status: "not_started",
    daysAgo: 10,
  },
  {
    who: "tanya",
    by: "shruti",
    title: "Read one paper with Lavanya and summarise it",
    dueIn: 10,
    status: "in_progress",
    daysAgo: 7,
  },
  {
    who: "rohan",
    by: "neel",
    title: "Pick a Kaggle playground competition",
    dueIn: 4,
    status: "not_started",
    daysAgo: 20,
  },
];

export async function seedResources(db: ScriptDb, cast: SeedCast): Promise<void> {
  const who = (key: string) => {
    const memberId = cast.id[key];
    if (!memberId) throw new Error(`Unknown cast key: ${key}`);
    return memberId;
  };
  const ids: Record<string, string> = {};
  const res = (key: string) => {
    const resourceId = ids[key];
    if (!resourceId) throw new Error(`Unknown resource key: ${key}`);
    return resourceId;
  };

  const base = (r: ResourceSeed) => ({
    title: r.title,
    url: r.url,
    type: r.type,
    topic: r.topic,
    siteName: r.siteName,
    description: r.description,
    note: r.note ?? null,
    submittedBy: who(r.by),
    createdAt: ago(r.daysAgo),
    updatedAt: ago(r.daysAgo),
  });

  for (const r of LIBRARY) {
    const [row] = await db
      .insert(resources)
      .values({
        ...base(r),
        reviewStatus: "published",
        reviewedBy: who("ananya"),
        reviewedAt: ago(Math.max(r.daysAgo - 1, 0)),
      })
      .returning({ id: resources.id });
    ids[r.key] = row!.id;
  }
  for (const r of PENDING) {
    const [row] = await db
      .insert(resources)
      .values({ ...base(r), reviewStatus: "pending_review" })
      .returning({ id: resources.id });
    ids[r.key] = row!.id;
  }
  await db.insert(resources).values({
    ...base(DECLINED),
    reviewStatus: "declined",
    declineReason: DECLINED.reason,
    reviewedBy: who(DECLINED.reviewer),
    reviewedAt: ago(DECLINED.daysAgo - 1),
  });

  // Assignments: one learning item per (person, resource), mixed statuses, some stale.
  const assigned: (typeof learningItems.$inferInsert)[] = [];
  for (const [person, { statuses, lastActiveDaysAgo }] of Object.entries(PROGRESS)) {
    for (const [key, status] of Object.entries(statuses)) {
      const a = ASSIGNMENTS[key];
      const r = LIBRARY.find((l) => l.key === key);
      if (!a || !r) throw new Error(`No assignment for ${key}`);
      assigned.push({
        memberId: who(person),
        kind: "resource",
        resourceId: res(key),
        title: r.title,
        dueDate: a.dueIn === null ? null : istDate(a.dueIn),
        status,
        assignedBy: who(a.by),
        createdAt: ago(a.daysAgo),
        // Untouched items were last updated when assigned; anything started moved at their last activity.
        updatedAt: ago(status === "not_started" ? a.daysAgo : Math.min(a.daysAgo, lastActiveDaysAgo)),
      });
    }
  }
  for (const item of ITEMS) {
    assigned.push({
      memberId: who(item.who),
      kind: "item",
      title: item.title,
      dueDate: item.dueIn === null ? null : istDate(item.dueIn),
      status: item.status,
      assignedBy: who(item.by),
      createdAt: ago(item.daysAgo),
      updatedAt: ago(
        item.status === "not_started"
          ? item.daysAgo
          : Math.min(item.daysAgo, PROGRESS[item.who]?.lastActiveDaysAgo ?? item.daysAgo),
      ),
    });
  }
  await db.insert(learningItems).values(assigned);

  const bookmarks: [string, string][] = [
    ["arjun", "attention_paper"],
    ["arjun", "zero_to_hero"],
    ["sara", "mdn_learn"],
    ["dev", "made_with_ml"],
    ["meher", "usaco_guide"],
    ["tanya", "how_to_read"],
  ];
  await db
    .insert(resourceBookmarks)
    .values(bookmarks.map(([m, r]) => ({ memberId: who(m), resourceId: res(r) })));

  console.log(
    `  ${LIBRARY.length} published resources, ${PENDING.length} pending, 1 declined; ${assigned.length} learning items; ${bookmarks.length} bookmarks`,
  );
}
