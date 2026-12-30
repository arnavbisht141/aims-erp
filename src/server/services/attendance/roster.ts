import "server-only";
import { inArray, ne } from "drizzle-orm";
import type { Queryable } from "@/server/db";
import { memberAliases, memberEmails, members } from "@/server/db/schema";
import { buildRoster, type Roster } from "./match";

export type RosterPerson = {
  id: string;
  name: string;
  avatarUrl: string | null;
  gradYear: number;
  status: string;
};

/**
 * Everyone who could appear in an attendance list (active members and alumni, never inactive),
 * with emails and learned aliases, flagged by whether they were expected at this meet.
 */
export async function loadRoster(
  q: Queryable,
  expected: ReadonlySet<string>,
): Promise<{ roster: Roster; people: Map<string, RosterPerson> }> {
  const rows = await q
    .select({
      id: members.id,
      name: members.name,
      avatarUrl: members.avatarUrl,
      rollNo: members.rollNo,
      gradYear: members.gradYear,
      status: members.status,
    })
    .from(members)
    .where(ne(members.status, "inactive"));
  const ids = rows.map((r) => r.id);
  const [emails, aliases] = ids.length
    ? await Promise.all([
        q
          .select({ memberId: memberEmails.memberId, email: memberEmails.email })
          .from(memberEmails)
          .where(inArray(memberEmails.memberId, ids)),
        q
          .select({ memberId: memberAliases.memberId, alias: memberAliases.alias })
          .from(memberAliases)
          .where(inArray(memberAliases.memberId, ids)),
      ])
    : [[], []];
  const emailsBy = new Map<string, string[]>();
  for (const e of emails) emailsBy.set(e.memberId, [...(emailsBy.get(e.memberId) ?? []), e.email]);
  const aliasesBy = new Map<string, string[]>();
  for (const a of aliases) aliasesBy.set(a.memberId, [...(aliasesBy.get(a.memberId) ?? []), a.alias]);
  const roster = buildRoster(
    rows.map((r) => ({
      id: r.id,
      name: r.name,
      rollNo: r.rollNo,
      emails: emailsBy.get(r.id) ?? [],
      aliases: aliasesBy.get(r.id) ?? [],
      inAudience: expected.has(r.id),
    })),
  );
  return {
    roster,
    people: new Map(
      rows.map((r) => [
        r.id,
        { id: r.id, name: r.name, avatarUrl: r.avatarUrl, gradYear: r.gradYear, status: r.status },
      ]),
    ),
  };
}
