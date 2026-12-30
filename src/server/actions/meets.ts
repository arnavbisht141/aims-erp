"use server";
import { and, eq, inArray, ne } from "drizzle-orm";
import {
  meetDocumentSchema,
  meetFormSchema,
  meetIdSchema,
  minutesSchema,
  removeDocumentSchema,
} from "@/features/meets/schemas";
import { assertCan, can, type Viewer } from "@/server/authz/access";
import { canEditMeet, canWriteMinutes } from "@/server/authz/policies";
import type { Tx } from "@/server/db";
import { meetCustomAudience, meetDocuments, meetMinutes, meets, members, projects } from "@/server/db/schema";
import { loadSettings } from "@/server/data/settings";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "@/server/errors";
import { resolveExpectedAudience } from "@/server/services/attendance/audience";
import { audit } from "@/server/services/audit";
import { notify } from "@/server/services/notify";
import { formatDateTime } from "@/lib/dates";
import { action } from "./_action";
import type { z } from "zod";

type MeetInput = z.output<typeof meetFormSchema>;

async function loadMeet(tx: Tx, meetId: string) {
  const [m] = await tx.select().from(meets).where(eq(meets.id, meetId)).limit(1);
  if (!m) throw new NotFoundError("That meet doesn't exist anymore.");
  return m;
}

/** Checks that need the database: the type exists in settings, the project and custom members are real. */
async function validateMeetInput(tx: Tx, input: MeetInput) {
  const settings = await loadSettings(tx);
  if (!settings.meetTypes.some((t) => t.key === input.type))
    throw new ValidationError("Pick a meet type.", { type: ["Pick a meet type."] });
  if (input.audience.kind === "project") {
    const [p] = await tx
      .select({ id: projects.id })
      .from(projects)
      .where(eq(projects.id, input.audience.projectId))
      .limit(1);
    if (!p) throw new ValidationError("Pick a project.", { audience: ["Pick a project."] });
  }
  const customIds = input.audience.kind === "custom" ? [...new Set(input.customMemberIds)] : [];
  if (customIds.length) {
    const found = await tx
      .select({ id: members.id })
      .from(members)
      .where(and(inArray(members.id, customIds), ne(members.status, "inactive")));
    if (found.length !== customIds.length)
      throw new ValidationError("Some of those people aren't on the roster.", {
        customMemberIds: ["Some of those people aren't on the roster."],
      });
  }
  return { settings, customIds };
}

function meetValues(input: MeetInput) {
  return {
    title: input.title,
    description: input.description,
    type: input.type,
    mode: input.mode,
    startsAt: input.startsAt,
    endsAt: input.endsAt,
    location: input.location,
    meetLink: input.meetLink,
    audience: input.audience,
    projectId: input.audience.kind === "project" ? input.audience.projectId : null,
    countsTowardStats: input.countsTowardStats,
    presentThresholdMinutes: input.mode === "offline" ? null : input.presentThresholdMinutes,
  };
}

async function notifyAudience(
  tx: Tx,
  viewer: Viewer,
  meet: {
    id: string;
    title: string;
    type: string;
    audience: MeetInput["audience"];
    startsAt: Date;
    endsAt: Date;
  },
  rollover: { month: number; day: number },
  afterCommit: (fn: () => Promise<void>) => void,
  title: string,
) {
  const recipients = await resolveExpectedAudience(tx, meet, rollover);
  await notify(
    tx,
    {
      recipients: [...recipients],
      type: "meet.scheduled",
      title,
      body: formatDateTime(meet.startsAt),
      link: `/meets/${meet.id}`,
      actorId: viewer.memberId,
      entity: { type: "meet", id: meet.id },
      // GBMs also go out by email straight away [D-023].
      email: meet.type === "gbm" ? "immediate" : undefined,
    },
    afterCommit,
  );
}

/** Council and attendance managers schedule meets [Open C15 default]; the audience hears about it. */
export const createMeet = action(meetFormSchema, async (input, { viewer, tx, now, afterCommit }) => {
  assertCan(viewer, "meet.create", "Only council and attendance managers can schedule meets.");
  const { settings, customIds } = await validateMeetInput(tx, input);
  const [meet] = await tx
    .insert(meets)
    .values({ ...meetValues(input), createdBy: viewer.memberId })
    .returning({
      id: meets.id,
      title: meets.title,
      type: meets.type,
      audience: meets.audience,
      startsAt: meets.startsAt,
      endsAt: meets.endsAt,
    });
  if (!meet) throw new Error("insert failed");
  if (customIds.length)
    await tx.insert(meetCustomAudience).values(customIds.map((memberId) => ({ meetId: meet.id, memberId })));
  if (input.notify && meet.endsAt.getTime() > now.getTime()) {
    await notifyAudience(
      tx,
      viewer,
      meet,
      settings.rollover,
      afterCommit,
      `New ${settings.meetTypes.find((t) => t.key === meet.type)?.label ?? "meet"}: ${meet.title}`,
    );
  }
  return { meetId: meet.id };
});

export const updateMeet = action(meetFormSchema, async (input, { viewer, tx, now, afterCommit }) => {
  if (!input.meetId) throw new ValidationError("Missing meet.");
  const current = await loadMeet(tx, input.meetId);
  if (!canEditMeet(viewer, current))
    throw new ForbiddenError("Only the person who scheduled this meet, or council, can edit it.");
  if (current.status === "cancelled")
    throw new ConflictError("This meet was cancelled. Schedule a new one instead.");
  const { settings, customIds } = await validateMeetInput(tx, input);
  await tx.update(meets).set(meetValues(input)).where(eq(meets.id, current.id));
  await tx.delete(meetCustomAudience).where(eq(meetCustomAudience.meetId, current.id));
  if (customIds.length)
    await tx
      .insert(meetCustomAudience)
      .values(customIds.map((memberId) => ({ meetId: current.id, memberId })));
  const moved =
    current.startsAt.getTime() !== input.startsAt.getTime() ||
    current.endsAt.getTime() !== input.endsAt.getTime();
  if (moved) {
    await audit(tx, viewer.memberId, "meet.reschedule", "meet", current.id, {
      before: { startsAt: current.startsAt, endsAt: current.endsAt },
      after: { startsAt: input.startsAt, endsAt: input.endsAt },
    });
    if (input.notify && input.endsAt.getTime() > now.getTime()) {
      await notifyAudience(
        tx,
        viewer,
        { ...current, ...meetValues(input), id: current.id },
        settings.rollover,
        afterCommit,
        `Moved: ${input.title}`,
      );
    }
  }
  return { meetId: current.id };
});

export const cancelMeet = action(meetIdSchema, async ({ meetId }, { viewer, tx, now, afterCommit }) => {
  const m = await loadMeet(tx, meetId);
  if (!canEditMeet(viewer, m))
    throw new ForbiddenError("Only the person who scheduled this meet, or council, can cancel it.");
  if (m.status === "cancelled") return { meetId };
  if (m.status === "completed")
    throw new ConflictError("Attendance is already in for this one, so it can't be cancelled.");
  await tx.update(meets).set({ status: "cancelled" }).where(eq(meets.id, meetId));
  await audit(tx, viewer.memberId, "meet.cancel", "meet", meetId, {
    before: { status: m.status },
    after: { status: "cancelled" },
  });
  if (m.endsAt.getTime() > now.getTime()) {
    const settings = await loadSettings(tx);
    await notifyAudience(tx, viewer, m, settings.rollover, afterCommit, `Cancelled: ${m.title}`);
  }
  return { meetId };
});

/** Minutes are markdown-lite, written by minutes.write holders or the meet's creator (docs/modules/09 §4). */
export const saveMinutes = action(minutesSchema, async ({ meetId, bodyMd }, { viewer, tx }) => {
  const m = await loadMeet(tx, meetId);
  if (!canWriteMinutes(viewer, m))
    throw new ForbiddenError(
      "Minutes are written by the minutes keeper, council or whoever scheduled the meet.",
    );
  await tx
    .insert(meetMinutes)
    .values({ meetId, bodyMd, updatedBy: viewer.memberId })
    .onConflictDoUpdate({
      target: meetMinutes.meetId,
      set: { bodyMd, updatedBy: viewer.memberId, updatedAt: new Date() },
    });
  return { meetId };
});

/** Links only, no uploads [Open C14 default]: slides, Drive folders, recordings. */
export const addMeetDocument = action(meetDocumentSchema, async (input, { viewer, tx }) => {
  const m = await loadMeet(tx, input.meetId);
  if (!canWriteMinutes(viewer, m))
    throw new ForbiddenError("Only people who can write minutes can add links here.");
  const [doc] = await tx
    .insert(meetDocuments)
    .values({
      meetId: m.id,
      title: input.title,
      url: input.url,
      kind: input.kind,
      createdBy: viewer.memberId,
    })
    .returning({ id: meetDocuments.id });
  return { documentId: doc!.id };
});

export const removeMeetDocument = action(removeDocumentSchema, async ({ documentId }, { viewer, tx }) => {
  const [doc] = await tx
    .select({ id: meetDocuments.id, meetId: meetDocuments.meetId, createdBy: meetDocuments.createdBy })
    .from(meetDocuments)
    .where(eq(meetDocuments.id, documentId))
    .limit(1);
  if (!doc) throw new NotFoundError();
  const m = await loadMeet(tx, doc.meetId);
  if (!canWriteMinutes(viewer, m) && doc.createdBy !== viewer.memberId && !can(viewer, "meet.manage_any")) {
    throw new ForbiddenError("Only people who can write minutes can remove links here.");
  }
  await tx.delete(meetDocuments).where(eq(meetDocuments.id, documentId));
  return { meetId: doc.meetId };
});
