import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { compareTasks } from "@/features/tasks/logic";
import { createTask, deleteTask, updateTask, updateTaskStatus } from "@/server/actions/tasks";
import { canCreateTasks, getMyOpenTasks, getTask, getTaskFormOptions, listTasks } from "@/server/data/tasks";
import { db } from "@/server/db";
import { notifications, projectMembers, projects, tasks } from "@/server/db/schema";
import { createTestDb } from "../helpers/db";
import { createCast, viewerFor, type Cast } from "../helpers/factories";
import { actAs } from "../helpers/state";

let t: Awaited<ReturnType<typeof createTestDb>>;
let cast: Cast;
let projectId: string;

beforeAll(async () => {
  t = await createTestDb();
  cast = await createCast();
  // A 1st year leading a project, with another 1st year on the team.
  const [p] = await db
    .insert(projects)
    .values({
      slug: "mess-bot",
      title: "Mess menu bot",
      kind: "independent",
      status: "active",
      proposedBy: cast.firstYear.id,
    })
    .returning();
  projectId = p!.id;
  await db.insert(projectMembers).values([
    { projectId, memberId: cast.firstYear.id, role: "lead" },
    { projectId, memberId: cast.firstYear2.id, role: "member" },
  ]);
});
afterAll(() => t.close());

async function createAs(by: { id: string }, input: Parameters<typeof createTask>[0]) {
  actAs(await viewerFor(by.id));
  return createTask(input);
}

describe("creating tasks (docs/modules/06)", () => {
  it("core can create and assign [Open C17]; the assignee is notified", async () => {
    const res = await createAs(cast.core, {
      title: "Book the seminar hall",
      assigneeId: cast.firstYear.id,
      dueDate: "2027-01-05",
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.assigneeFirstName).toBe("Arjun");
    const [n] = await db
      .select()
      .from(notifications)
      .where(and(eq(notifications.type, "task.assigned"), eq(notifications.entityId, res.data.id)));
    expect(n?.recipientId).toBe(cast.firstYear.id);
    expect(n?.link).toBe(`/tasks/${res.data.id}`);
  });

  it("a 1st year without a project can't assign tasks", async () => {
    const res = await createAs(cast.firstYear2, { title: "Nope", assigneeId: cast.firstYear.id });
    expect(!res.ok && res.error.code).toBe("forbidden");
    expect(await canCreateTasks(await viewerFor(cast.firstYear2.id))).toBe(false);
    expect(await getTaskFormOptions(await viewerFor(cast.firstYear2.id))).toBeNull();
  });

  it("a project lead can assign within their project, to their team only", async () => {
    expect(await canCreateTasks(await viewerFor(cast.firstYear.id))).toBe(true);
    const ok = await createAs(cast.firstYear, {
      title: "Scrape the menu",
      assigneeId: cast.firstYear2.id,
      context: { type: "project", id: projectId },
    });
    expect(ok.ok).toBe(true);
    const outsider = await createAs(cast.firstYear, {
      title: "Help",
      assigneeId: cast.core.id,
      context: { type: "project", id: projectId },
    });
    expect(!outsider.ok && outsider.error.fieldErrors?.assigneeId).toEqual([
      "Pick someone on the project team.",
    ]);
    const noContext = await createAs(cast.firstYear, { title: "Help", assigneeId: cast.firstYear2.id });
    expect(!noContext.ok && noContext.error.code).toBe("forbidden");
  });

  it("validates with the prototype copy", async () => {
    const res = await createAs(cast.council, { title: "  ", assigneeId: "" });
    expect(!res.ok && res.error.fieldErrors).toMatchObject({
      title: ["Enter a task title."],
      assigneeId: ["Choose who the task is for."],
    });
  });

  it("only links contexts the creator can see", async () => {
    const [proposal] = await db
      .insert(projects)
      .values({
        slug: "secret",
        title: "Secret proposal",
        kind: "independent",
        status: "proposed",
        proposedBy: cast.council.id,
      })
      .returning();
    // Core holds project.view_proposals, so linking a proposal is fine for them.
    expect(
      (
        await createAs(cast.core, {
          title: "Review",
          assigneeId: cast.core.id,
          context: { type: "project", id: proposal!.id },
        })
      ).ok,
    ).toBe(true);
    // A context that doesn't exist (or isn't visible) is rejected on the field.
    const bogus = await createAs(cast.core, {
      title: "Review",
      assigneeId: cast.core.id,
      context: { type: "poll", id: proposal!.id },
    });
    expect(!bogus.ok && bogus.error.fieldErrors?.context).toEqual([
      "That link isn't available. Pick something else.",
    ]);
  });

  it("hides a context's title from people who can't see the context", async () => {
    const [proposal] = await db
      .insert(projects)
      .values({
        slug: "hidden-idea",
        title: "Hidden idea",
        kind: "independent",
        status: "proposed",
        proposedBy: cast.core.id,
      })
      .returning();
    const res = await createAs(cast.core, {
      title: "Polish the pitch",
      assigneeId: cast.firstYear.id,
      context: { type: "project", id: proposal!.id },
    });
    if (!res.ok) throw new Error(res.error.message);
    const asAssignee = await getTask(await viewerFor(cast.firstYear.id), res.data.id);
    expect(asAssignee?.context).toBeNull(); // 1st years can't see others' proposals
    expect((await getTask(await viewerFor(cast.core.id), res.data.id))?.context?.label).toBe("Hidden idea");
  });
});

describe("task visibility per tier (docs/03 §5.7 privacy)", () => {
  let taskId: string;
  beforeAll(async () => {
    const res = await createAs(cast.core, {
      title: "Print posters",
      description: "A3, 20 copies",
      assigneeId: cast.attendanceManager.id,
    });
    if (!res.ok) throw new Error(res.error.message);
    taskId = res.data.id;
  });

  it("assignee, creator, council and honorable incl. alumni (task.view_all) see it; other members don't", async () => {
    for (const who of [
      cast.attendanceManager,
      cast.core,
      cast.council,
      cast.honorable,
      cast.alumni,
      cast.techAdmin,
    ]) {
      expect(await getTask(await viewerFor(who.id), taskId), who.name).not.toBeNull();
    }
    for (const who of [cast.firstYear, cast.firstYear2]) {
      expect(await getTask(await viewerFor(who.id), taskId), who.name).toBeNull();
      const all = await listTasks(await viewerFor(who.id), { scope: "all" });
      expect(all.tasks.map((x) => x.id)).not.toContain(taskId);
      expect(JSON.stringify(all)).not.toContain("Print posters");
    }
  });

  it("scopes: assigned to me, created by me, all (only with task.view_all)", async () => {
    const mine = await listTasks(await viewerFor(cast.attendanceManager.id), { scope: "assigned" });
    expect(mine.tasks.map((x) => x.id)).toContain(taskId);
    const created = await listTasks(await viewerFor(cast.core.id), { scope: "created" });
    expect(created.tasks.map((x) => x.id)).toContain(taskId);
    const council = await listTasks(await viewerFor(cast.council.id), { scope: "all" });
    expect(council.canViewAll).toBe(true);
    expect(council.tasks.map((x) => x.id)).toContain(taskId);
    const core = await listTasks(await viewerFor(cast.core.id), { scope: "all" });
    expect(core.canViewAll).toBe(false);
    expect(core.scope).toBe("assigned"); // falls back instead of leaking
  });

  it("orders in progress → to do → done, then due date (none last), then newest", async () => {
    actAs(await viewerFor(cast.council.id));
    const ids: string[] = [];
    for (const [title, dueDate] of [
      ["A", "2027-02-01"],
      ["B", undefined],
      ["C", "2027-01-10"],
      ["D", undefined],
    ] as const) {
      const r = await createTask({ title, assigneeId: cast.council.id, dueDate });
      if (r.ok) ids.push(r.data.id);
    }
    await updateTaskStatus({ taskId: ids[0]!, status: "done" });
    await updateTaskStatus({ taskId: ids[1]!, status: "in_progress" });
    const list = await listTasks(await viewerFor(cast.council.id), { scope: "assigned" });
    expect(list.tasks.map((x) => x.id)).toEqual([...list.tasks].sort(compareTasks).map((x) => x.id));
    expect(list.tasks.map((x) => x.title)).toEqual(["B", "C", "D", "A"]);
    expect(list.counts).toEqual({ todo: 2, in_progress: 1, done: 1 });
  });
});

describe("status, edit and delete rules (docs/03 §6)", () => {
  let taskId: string;
  beforeAll(async () => {
    const res = await createAs(cast.core, { title: "Order pizza", assigneeId: cast.firstYear.id });
    if (!res.ok) throw new Error(res.error.message);
    taskId = res.data.id;
  });

  it("the assignee can move status; done stamps completedAt; outsiders can't", async () => {
    actAs(await viewerFor(cast.firstYear.id));
    expect((await updateTaskStatus({ taskId, status: "done" })).ok).toBe(true);
    const [row] = await db.select().from(tasks).where(eq(tasks.id, taskId));
    expect(row?.completedAt).not.toBeNull();
    expect((await updateTaskStatus({ taskId, status: "todo" })).ok).toBe(true);
    const [again] = await db.select().from(tasks).where(eq(tasks.id, taskId));
    expect(again?.completedAt).toBeNull();

    actAs(await viewerFor(cast.firstYear2.id));
    const denied = await updateTaskStatus({ taskId, status: "done" });
    expect(!denied.ok && denied.error.code).toBe("not_found"); // can't even see it
  });

  it("only the creator or task.manage_any edits and deletes; reassigning notifies the new assignee", async () => {
    actAs(await viewerFor(cast.firstYear.id));
    const assigneeEdit = await updateTask({
      taskId,
      title: "Order pizza (veg)",
      assigneeId: cast.firstYear.id,
    });
    expect(!assigneeEdit.ok && assigneeEdit.error.code).toBe("forbidden");

    actAs(await viewerFor(cast.core.id));
    expect(
      (await updateTask({ taskId, title: "Order pizza (veg)", assigneeId: cast.firstYear2.id })).ok,
    ).toBe(true);
    const notes = await db
      .select()
      .from(notifications)
      .where(and(eq(notifications.entityId, taskId), eq(notifications.recipientId, cast.firstYear2.id)));
    expect(notes).toHaveLength(1);

    actAs(await viewerFor(cast.council.id)); // task.manage_any
    expect((await deleteTask({ taskId })).ok).toBe(true);
    expect(await getTask(await viewerFor(cast.core.id), taskId)).toBeNull();
  });

  it("home shows the viewer's open tasks in task order", async () => {
    const open = await getMyOpenTasks(await viewerFor(cast.council.id), 10);
    expect(open.every((x) => x.status !== ("done" as string))).toBe(true);
    expect(open[0]?.status).toBe("in_progress");
  });
});
