"use server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { accessRequests, memberEmails, members } from "@/server/db/schema";
import { ConflictError } from "@/server/errors";
import { notify } from "@/server/services/notify";
import { emailField, optionalText, requiredText } from "@/lib/validation";
import { publicAction } from "./_action";

/**
 * "Request access" from the not-on-list page (docs/04 §3). Anyone can ask; a tech admin approves
 * with one tap. One pending request per email (unique index), so it can't be spammed per address.
 */
export const requestAccess = publicAction(
  z.object({
    name: requiredText("Tell us your name.", 80),
    email: emailField,
    gradYear: z.coerce.number().int().min(2000, "Pick your graduation year.").max(2100).optional(),
    message: optionalText(500),
  }),
  async (input, { tx, afterCommit }) => {
    const [listed] = await tx
      .select({ id: memberEmails.id })
      .from(memberEmails)
      .where(eq(memberEmails.email, input.email))
      .limit(1);
    if (listed) throw new ConflictError("That email is already on the list. Try signing in with it.");
    const [pending] = await tx
      .select({ id: accessRequests.id })
      .from(accessRequests)
      .where(and(eq(accessRequests.email, input.email), eq(accessRequests.status, "pending")))
      .limit(1);
    if (pending) return { alreadyPending: true };
    const [req] = await tx
      .insert(accessRequests)
      .values({
        name: input.name,
        email: input.email,
        gradYear: input.gradYear ?? null,
        message: input.message,
      })
      .returning({ id: accessRequests.id });
    const admins = await tx.select({ id: members.id }).from(members).where(eq(members.isTechAdmin, true));
    await notify(
      tx,
      {
        recipients: admins.map((a) => a.id),
        type: "access.requested",
        title: `${input.name} asked to join AIMS`,
        body: input.email,
        link: "/admin/access-requests",
        entity: { type: "access_request", id: req!.id },
      },
      afterCommit,
    );
    return { alreadyPending: false };
  },
);
