"use server";
import { eq } from "drizzle-orm";
import { canEditProfile } from "@/server/authz/policies";
import type { Tx } from "@/server/db";
import { memberInterests, memberLinks, memberSkills, members } from "@/server/db/schema";
import { ConflictError, ForbiddenError, NotFoundError } from "@/server/errors";
import { audit } from "@/server/services/audit";
import { awardBadge } from "@/server/services/badges";
import { isUniqueViolation } from "@/server/errors";
import { profileSchema } from "@/lib/schemas/profile";
import { action } from "./_action";
import type { z } from "zod";

type ProfileData = z.output<typeof profileSchema>;

async function writeProfile(
  tx: Tx,
  memberId: string,
  input: ProfileData,
  opts: { allowRollNo: boolean; now: Date; onboard?: boolean },
) {
  const [current] = await tx.select().from(members).where(eq(members.id, memberId)).limit(1);
  if (!current) throw new NotFoundError();
  // Roll number comes from the roster; members may fill it only if it's empty (docs/04 §5).
  const rollNo =
    opts.allowRollNo || !current.rollNo
      ? (input.rollNo?.toUpperCase().replace(/\s+/g, "") ?? current.rollNo)
      : current.rollNo;
  try {
    await tx
      .update(members)
      .set({
        name: input.name,
        pronouns: input.pronouns,
        bio: input.bio,
        phone: input.phone,
        phoneVisible: input.phone ? input.phoneVisible : false,
        openToCollab: input.openToCollab,
        rollNo,
        ...(opts.onboard && !current.onboardedAt ? { onboardedAt: opts.now } : {}),
      })
      .where(eq(members.id, memberId));
  } catch (err) {
    if (isUniqueViolation(err, "members_roll_no_unique"))
      throw new ConflictError("That roll number belongs to someone else.");
    throw err;
  }
  await tx.delete(memberSkills).where(eq(memberSkills.memberId, memberId));
  if (input.skills.length)
    await tx.insert(memberSkills).values(input.skills.map((label) => ({ memberId, label })));
  await tx.delete(memberInterests).where(eq(memberInterests.memberId, memberId));
  if (input.interests.length)
    await tx.insert(memberInterests).values(input.interests.map((label) => ({ memberId, label })));
  await tx.delete(memberLinks).where(eq(memberLinks.memberId, memberId));
  if (input.links.length)
    await tx
      .insert(memberLinks)
      .values(input.links.map((l) => ({ memberId, platform: l.platform, url: l.url })));
  return current;
}

/** Members edit only their own profile; the tech admin can edit anyone's, audited (docs/modules/01). */
export const updateProfile = action(profileSchema, async (input, { viewer, tx, now }) => {
  const memberId = input.memberId ?? viewer.memberId;
  if (!canEditProfile(viewer, { id: memberId }))
    throw new ForbiddenError("You can only edit your own profile.");
  const before = await writeProfile(tx, memberId, input, { allowRollNo: viewer.isTechAdmin, now });
  if (memberId !== viewer.memberId) {
    await audit(tx, viewer.memberId, "profile.admin_edit", "member", memberId, {
      before: { name: before.name, rollNo: before.rollNo },
      after: { name: input.name, rollNo: input.rollNo },
    });
  }
  return { memberId };
});

/** Finish the /welcome flow: save the profile, stamp onboardedAt, award "First Steps". */
export const completeOnboarding = action(
  profileSchema.omit({ memberId: true }),
  async (input, { viewer, tx, now, afterCommit }) => {
    await writeProfile(tx, viewer.memberId, input, { allowRollNo: false, now, onboard: true });
    await awardBadge(tx, { memberId: viewer.memberId, badgeKey: "first_steps" }, afterCommit);
    return { memberId: viewer.memberId };
  },
  { event: "onboarding.completed" },
);
