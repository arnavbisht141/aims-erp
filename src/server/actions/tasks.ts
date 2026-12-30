"use server";
import { and, eq, ne } from "drizzle-orm";
import { firstName } from "@/lib/format";
import {
  createTaskSchema,
  deleteTaskSchema,
  taskStatusSchema,
  updateTaskSchema,
  type TaskContextRef,
} from "@/features/tasks/schema";
import { can, type Viewer } from "@/server/authz/access";
import { canEditTask, canUpdateTaskStatus, canViewTask } from "@/server/authz/policies";
import type { Tx } from "@/server/db";
import { comments, members, tasks } from "@/server/db/schema";
import { canViewEntity } from "@/server/data/comments";
import { listLedProjects } from "@/server/data/tasks";
import { ForbiddenError, NotFoundError, ValidationError } from "@/server/errors";
import { notify } from "@/server/services/notify";
import { action } from "./_action";

/**
 * Tasks (docs/modules/06). Create: `task.create`, or a project lead assigning within their project
 * to someone on the team [Proposed]. Status: assignee, creator, `task.manage_any`. Edit/delete:
 * creator or `task.manage_any` (docs/03 §6).
 */

async function activeAssignee(tx: Tx, memberId: string) {
  const [m] = await tx
    .select({ id: members.id, name: members.name })
    .from(members)
    .where(and(eq(members.id, memberId), ne(members.status, "inactive")))
    .limit(1);
  if (!m)
    throw new ValidationError("Check the highlighted fields.", {
      assigneeId: ["Choose who the task is for."],
    });
  return m;
}

/** Without `task.create`, you may only assign tasks inside a project you lead, to its team. */
async function assertMayAssign(tx: Tx, viewer: Viewer, context: TaskContextRef | null, assigneeId: string) {
  if (can(viewer, "task.create")) return;
  if (context?.type !== "project")
    throw new ForbiddenError("Only co-heads, council and project leads can assign tasks.");
  const led = (await listLedProjects(viewer, tx)).find((p) => p.id === context.id);
  if (!led) throw new ForbiddenError("You can assign tasks only in projects you lead.");
  if (!led.teamIds.includes(assigneeId)) {
    throw new ValidationError("Check the highlighted fields.", {
      assigneeId: ["Pick someone on the project team."],
    });
  }
}

async function assertContextVisible(tx: Tx, viewer: Viewer, context: TaskContextRef | null) {
  if (context && !(await canViewEntity(viewer, context.type, context.id, tx))) {
    throw new ValidationError("Check the highlighted fields.", {
      context: ["That link isn't available. Pick something else."],
    });
  }
}

export const createTask = action(createTaskSchema, async (input, { viewer, tx, afterCommit }) => {
  const assignee = await activeAssignee(tx, input.assigneeId);
  await assertMayAssign(tx, viewer, input.context, assignee.id);
  await assertContextVisible(tx, viewer, input.context);
  const [t] = await tx
    .insert(tasks)
    .values({
      title: input.title,
      description: input.description ?? "",
      assigneeId: assignee.id,
      createdBy: viewer.memberId,
      dueDate: input.dueDate,
      contextType: input.context?.type ?? null,
      contextId: input.context?.id ?? null,
    })
    .returning({ id: tasks.id });
  if (!t) throw new Error("task insert failed");
  await notify(
    tx,
    {
      recipients: [assignee.id],
      type: "task.assigned",
      title: `${firstName(viewer.name)} assigned you a task`,
      body: input.title,
      link: `/tasks/${t.id}`,
      actorId: viewer.memberId,
      entity: { type: "task", id: t.id },
    },
    afterCommit,
  );
  return { id: t.id, assigneeFirstName: assignee.id === viewer.memberId ? null : firstName(assignee.name) };
});

async function loadTask(tx: Tx, viewer: Viewer, taskId: string) {
  const [t] = await tx.select().from(tasks).where(eq(tasks.id, taskId)).limit(1);
  if (!t || !canViewTask(viewer, t))
    throw new NotFoundError("We couldn't find that task. It may have been deleted.");
  return t;
}

export const updateTask = action(updateTaskSchema, async (input, { viewer, tx, afterCommit }) => {
  const t = await loadTask(tx, viewer, input.taskId);
  if (!canEditTask(viewer, t)) throw new ForbiddenError("Only the person who created this task can edit it.");
  const assignee = await activeAssignee(tx, input.assigneeId);
  if (!can(viewer, "task.manage_any")) await assertMayAssign(tx, viewer, input.context, assignee.id);
  const contextChanged =
    input.context?.type !== (t.contextType ?? undefined) || input.context?.id !== (t.contextId ?? undefined);
  if (contextChanged) await assertContextVisible(tx, viewer, input.context);
  await tx
    .update(tasks)
    .set({
      title: input.title,
      description: input.description ?? "",
      assigneeId: assignee.id,
      dueDate: input.dueDate,
      contextType: input.context?.type ?? null,
      contextId: input.context?.id ?? null,
    })
    .where(eq(tasks.id, t.id));
  if (assignee.id !== t.assigneeId) {
    await notify(
      tx,
      {
        recipients: [assignee.id],
        type: "task.assigned",
        title: `${firstName(viewer.name)} assigned you a task`,
        body: input.title,
        link: `/tasks/${t.id}`,
        actorId: viewer.memberId,
        entity: { type: "task", id: t.id },
      },
      afterCommit,
    );
  }
  return { id: t.id };
});

export const updateTaskStatus = action(taskStatusSchema, async (input, { viewer, tx, now }) => {
  const t = await loadTask(tx, viewer, input.taskId);
  if (!canUpdateTaskStatus(viewer, t))
    throw new ForbiddenError("Only the assignee or the creator can change this task.");
  if (t.status !== input.status) {
    await tx
      .update(tasks)
      .set({ status: input.status, completedAt: input.status === "done" ? now : null })
      .where(eq(tasks.id, t.id));
  }
  return { id: t.id, status: input.status };
});

export const deleteTask = action(deleteTaskSchema, async (input, { viewer, tx }) => {
  const t = await loadTask(tx, viewer, input.taskId);
  if (!canEditTask(viewer, t))
    throw new ForbiddenError("Only the person who created this task can delete it.");
  // Comments are polymorphic (no FK), so remove the thread with its parent.
  await tx.delete(comments).where(and(eq(comments.parentType, "task"), eq(comments.parentId, t.id)));
  await tx.delete(tasks).where(eq(tasks.id, t.id));
  return { id: t.id };
});
