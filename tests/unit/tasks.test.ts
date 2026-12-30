import { describe, expect, it } from "vitest";
import { compareTasks, countByStatus, isOverdue } from "@/features/tasks/logic";
import { createTaskSchema, parseContextParam } from "@/features/tasks/schema";

type T = { id: string; status: "todo" | "in_progress" | "done"; dueDate: string | null; createdAt: string };

describe("compareTasks (ported from the prototype)", () => {
  it("sorts in progress → to do → done, then by due date with undated last, then newest first", () => {
    const tasks: T[] = [
      { id: "done-early", status: "done", dueDate: "2026-12-01", createdAt: "2026-11-01" },
      { id: "todo-nodate-new", status: "todo", dueDate: null, createdAt: "2026-12-29" },
      { id: "todo-nodate-old", status: "todo", dueDate: null, createdAt: "2026-12-01" },
      { id: "todo-jan-5", status: "todo", dueDate: "2027-01-05", createdAt: "2026-12-20" },
      { id: "todo-jan-2", status: "todo", dueDate: "2027-01-02", createdAt: "2026-12-10" },
      { id: "doing", status: "in_progress", dueDate: null, createdAt: "2026-12-15" },
    ];
    expect([...tasks].sort(compareTasks).map((t) => t.id)).toEqual([
      "doing",
      "todo-jan-2",
      "todo-jan-5",
      "todo-nodate-new",
      "todo-nodate-old",
      "done-early",
    ]);
  });
});

describe("isOverdue", () => {
  const today = "2026-12-30";
  it("is overdue only before today and only while not done", () => {
    expect(isOverdue({ status: "todo", dueDate: "2026-12-29" }, today)).toBe(true);
    expect(isOverdue({ status: "in_progress", dueDate: "2026-12-01" }, today)).toBe(true);
    expect(isOverdue({ status: "todo", dueDate: today }, today)).toBe(false);
    expect(isOverdue({ status: "done", dueDate: "2026-12-01" }, today)).toBe(false);
    expect(isOverdue({ status: "todo", dueDate: null }, today)).toBe(false);
  });
});

describe("countByStatus", () => {
  it("counts every status, including zeroes", () => {
    expect(countByStatus([{ status: "todo" }, { status: "todo" }, { status: "done" }])).toEqual({
      todo: 2,
      in_progress: 0,
      done: 1,
    });
  });
});

describe("parseContextParam (/tasks/new?context=type:id)", () => {
  const id = "3f1c2d4e-5a6b-4c7d-8e9f-0a1b2c3d4e5f";
  it("accepts known context types with a uuid", () => {
    expect(parseContextParam(`event:${id}`)).toEqual({ type: "event", id });
    expect(parseContextParam(`content_item:${id}`)).toEqual({ type: "content_item", id });
  });
  it("ignores anything else", () => {
    expect(parseContextParam(undefined)).toBeNull();
    expect(parseContextParam("event:not-a-uuid")).toBeNull();
    expect(parseContextParam(`wiki:${id}`)).toBeNull();
    expect(parseContextParam(id)).toBeNull();
  });
});

describe("task form validation", () => {
  it("needs a title and an assignee, with friendly copy", () => {
    const r = createTaskSchema.safeParse({ title: "  ", assigneeId: "" });
    expect(r.success).toBe(false);
    if (!r.success) {
      const byPath = Object.fromEntries(r.error.issues.map((i) => [String(i.path[0]), i.message]));
      expect(byPath.title).toBe("Enter a task title.");
      expect(byPath.assigneeId).toBe("Choose who the task is for.");
    }
  });
});
