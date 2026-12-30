import "server-only";
import { asc, eq, inArray, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import {
  countProgress,
  STALE_AFTER_DAYS,
  type ProgressCounts,
  type ProgressStatus,
} from "@/lib/schemas/learning";
import type { ResourceType } from "@/lib/schemas/resources";
import type { Tier } from "@/lib/tiers";
import { can, type Viewer } from "@/server/authz/access";
import { resolveTier, yearOfStudy } from "@/server/authz/tier";
import { db } from "@/server/db";
import { outer } from "@/server/db/sql";
import { learningItems, members, resources } from "@/server/db/schema";
import { getSettings } from "./settings";

/**
 * Learning progress DAL (docs/modules/08, privacy docs/03 §5.4).
 * A person's items are visible to that person and to `learning.view_all` holders, nobody else.
 * Never exposed on profiles or in the directory.
 */

export type PersonRef = { id: string; name: string; avatarUrl: string | null };

export type LearningEntry = {
  id: string;
  kind: "resource" | "item";
  title: string;
  status: ProgressStatus;
  dueDate: string | null;
  resource: { id: string; url: string; type: ResourceType; topic: string } | null;
  assignedBy: PersonRef | null;
  createdAt: Date;
  updatedAt: Date;
};

const assigner = alias(members, "assigner");

/** All entries for these learners, grouped by learner. Callers must have checked visibility. */
async function entriesFor(memberIds: readonly string[]): Promise<Map<string, LearningEntry[]>> {
  const out = new Map<string, LearningEntry[]>();
  if (memberIds.length === 0) return out;
  const rows = await db
    .select({
      id: learningItems.id,
      memberId: learningItems.memberId,
      kind: learningItems.kind,
      itemTitle: learningItems.title,
      status: learningItems.status,
      dueDate: learningItems.dueDate,
      createdAt: learningItems.createdAt,
      updatedAt: learningItems.updatedAt,
      resourceId: resources.id,
      resourceTitle: resources.title,
      resourceUrl: resources.url,
      resourceType: resources.type,
      resourceTopic: resources.topic,
      assignerId: assigner.id,
      assignerName: assigner.name,
      assignerAvatar: assigner.avatarUrl,
    })
    .from(learningItems)
    .leftJoin(resources, eq(resources.id, learningItems.resourceId))
    .leftJoin(assigner, eq(assigner.id, learningItems.assignedBy))
    .where(inArray(learningItems.memberId, [...memberIds]))
    // Unfinished first, then by due date (undated last), then oldest first.
    .orderBy(
      sql`case ${learningItems.status} when 'completed' then 1 else 0 end`,
      sql`${learningItems.dueDate} asc nulls last`,
      asc(learningItems.createdAt),
    );
  for (const r of rows) {
    const entry: LearningEntry = {
      id: r.id,
      kind: r.kind,
      // A resource item shows the resource's current title, so later edits carry through.
      title: r.resourceTitle ?? r.itemTitle,
      status: r.status,
      dueDate: r.dueDate,
      resource:
        r.resourceId && r.resourceUrl && r.resourceType && r.resourceTopic
          ? { id: r.resourceId, url: r.resourceUrl, type: r.resourceType, topic: r.resourceTopic }
          : null,
      assignedBy:
        r.assignerId && r.assignerName
          ? { id: r.assignerId, name: r.assignerName, avatarUrl: r.assignerAvatar }
          : null,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
    };
    out.set(r.memberId, [...(out.get(r.memberId) ?? []), entry]);
  }
  return out;
}

export type LearningList = { entries: LearningEntry[]; progress: ProgressCounts };

/** The viewer's own checklist. */
export async function getMyLearning(viewer: Viewer): Promise<LearningList> {
  const entries = (await entriesFor([viewer.memberId])).get(viewer.memberId) ?? [];
  return { entries, progress: countProgress(entries.map((e) => e.status)) };
}

/**
 * Someone's learning list: only for themselves or `learning.view_all` holders. Returns null for
 * anyone else (a 1st year can never fetch another person's items: 08 acceptance, privacy test).
 */
export async function getLearningFor(
  viewer: Viewer,
  memberId: string,
): Promise<(LearningList & { member: PersonRef }) | null> {
  if (memberId !== viewer.memberId && !can(viewer, "learning.view_all")) return null;
  const [m] = await db
    .select({ id: members.id, name: members.name, avatarUrl: members.avatarUrl, status: members.status })
    .from(members)
    .where(eq(members.id, memberId))
    .limit(1);
  if (!m || m.status === "inactive") return null;
  const entries = (await entriesFor([memberId])).get(memberId) ?? [];
  return {
    member: { id: m.id, name: m.name, avatarUrl: m.avatarUrl },
    entries,
    progress: countProgress(entries.map((e) => e.status)),
  };
}

export type LearnerRow = {
  member: PersonRef & { tier: Tier; yearOfStudy: number | null };
  progress: ProgressCounts;
  lastActivity: Date | null;
  /** Has unfinished items and no activity for STALE_AFTER_DAYS. */
  stale: boolean;
  /** Supportive flag for "might need a hand": unfinished work, and low progress or stale. */
  needsNudge: boolean;
  entries: LearningEntry[];
};

export type LearnerSort = "nudge" | "name" | "progress" | "activity";
export type LearnerScope = "first_years" | "all";

const DAY = 86_400_000;

/**
 * The core/council "1st-year progress" view (module 08). `learning.view_all` only; null otherwise.
 * `scope: "all"` adds anyone else who has learning items.
 */
export async function listLearnerProgress(
  viewer: Viewer,
  opts: { q?: string; sort?: LearnerSort; scope?: LearnerScope } = {},
  now = new Date(),
): Promise<LearnerRow[] | null> {
  if (!can(viewer, "learning.view_all")) return null;
  const { rollover } = await getSettings();
  const people = await db
    .select({
      id: members.id,
      name: members.name,
      avatarUrl: members.avatarUrl,
      gradYear: members.gradYear,
      tierOverride: members.tierOverride,
      tierOverrideUntil: members.tierOverrideUntil,
      hasItems: sql<boolean>`exists (select 1 from ${learningItems} where ${learningItems.memberId} = ${outer(members.id)})`,
    })
    .from(members)
    .where(eq(members.status, "active"))
    .orderBy(asc(members.name));

  const q = opts.q?.trim().toLowerCase();
  const chosen = people
    .map((p) => ({ ...p, tier: resolveTier(p, now, rollover), yos: yearOfStudy(p.gradYear, now, rollover) }))
    .filter((p) => p.yos !== null)
    .filter((p) => (opts.scope === "all" ? p.tier === "member" || p.hasItems : p.tier === "member"))
    .filter((p) => !q || p.name.toLowerCase().includes(q));

  const byMember = await entriesFor(chosen.map((p) => p.id));
  const rows: LearnerRow[] = chosen.map((p) => {
    const entries = byMember.get(p.id) ?? [];
    const progress = countProgress(entries.map((e) => e.status));
    const lastActivity = entries.reduce<Date | null>(
      (latest, e) => (!latest || e.updatedAt > latest ? e.updatedAt : latest),
      null,
    );
    const unfinished = progress.total > progress.completed;
    const stale =
      unfinished && (!lastActivity || now.getTime() - lastActivity.getTime() > STALE_AFTER_DAYS * DAY);
    return {
      member: { id: p.id, name: p.name, avatarUrl: p.avatarUrl, tier: p.tier, yearOfStudy: p.yos },
      progress,
      lastActivity,
      stale,
      needsNudge: unfinished && (stale || progress.percent < 34),
      entries,
    };
  });
  return sortLearners(rows, opts.sort ?? "nudge");
}

/** "Needs a nudge" = flagged first, then lowest %, then longest without activity; empty lists last. */
export function sortLearners(rows: LearnerRow[], sort: LearnerSort): LearnerRow[] {
  const byName = (a: LearnerRow, b: LearnerRow) => a.member.name.localeCompare(b.member.name);
  const activity = (r: LearnerRow) => r.lastActivity?.getTime() ?? 0;
  const sorted = [...rows];
  switch (sort) {
    case "name":
      return sorted.sort(byName);
    case "progress":
      return sorted.sort((a, b) => b.progress.percent - a.progress.percent || byName(a, b));
    case "activity":
      return sorted.sort((a, b) => activity(b) - activity(a) || byName(a, b));
    case "nudge":
      return sorted.sort((a, b) => {
        const emptyA = a.progress.total === 0 ? 1 : 0;
        const emptyB = b.progress.total === 0 ? 1 : 0;
        if (emptyA !== emptyB) return emptyA - emptyB;
        if (a.needsNudge !== b.needsNudge) return a.needsNudge ? -1 : 1;
        return a.progress.percent - b.progress.percent || activity(a) - activity(b) || byName(a, b);
      });
  }
}

/* ---------------- Home helper (contract with src/server/data/home.ts) ---------------- */

/** "My learning" on Home: totals plus the next few unfinished items (by due date). */
export async function getMyLearningSummary(viewer: Viewer): Promise<{
  total: number;
  completed: number;
  percent: number;
  next: { id: string; title: string; dueDate: string | null }[];
}> {
  const rows = await db
    .select({
      id: learningItems.id,
      status: learningItems.status,
      dueDate: learningItems.dueDate,
      title: sql<string>`coalesce(${resources.title}, ${learningItems.title})`,
      createdAt: learningItems.createdAt,
    })
    .from(learningItems)
    .leftJoin(resources, eq(resources.id, learningItems.resourceId))
    .where(eq(learningItems.memberId, viewer.memberId))
    .orderBy(sql`${learningItems.dueDate} asc nulls last`, asc(learningItems.createdAt));
  const progress = countProgress(rows.map((r) => r.status));
  return {
    total: progress.total,
    completed: progress.completed,
    percent: progress.percent,
    next: rows
      .filter((r) => r.status !== "completed")
      .slice(0, 3)
      .map((r) => ({ id: r.id, title: r.title, dueDate: r.dueDate })),
  };
}
