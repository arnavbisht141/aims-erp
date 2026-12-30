import "server-only";
import { cache } from "react";
import { and, count, eq, isNull, ne } from "drizzle-orm";
import type { Viewer } from "@/server/authz/access";
import { clientPermissions } from "@/server/authz/access";
import { db } from "@/server/db";
import { notifications, tasks } from "@/server/db/schema";

/** The small amount of per-viewer data the app chrome needs: unread count and open-task count. */
export const getShellData = cache(async (viewer: Viewer) => {
  const [[unread], [open]] = await Promise.all([
    db
      .select({ n: count() })
      .from(notifications)
      .where(and(eq(notifications.recipientId, viewer.memberId), isNull(notifications.readAt))),
    db
      .select({ n: count() })
      .from(tasks)
      .where(and(eq(tasks.assigneeId, viewer.memberId), ne(tasks.status, "done"))),
  ]);
  return {
    name: viewer.name,
    avatarUrl: viewer.avatarUrl,
    honorable: viewer.tier === "honorable",
    permissions: clientPermissions(viewer),
    unread: unread?.n ?? 0,
    openTasks: open?.n ?? 0,
  };
});
