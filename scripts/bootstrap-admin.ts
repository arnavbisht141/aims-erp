/**
 * pnpm admin:bootstrap <email> "<name>" <gradYear>
 * Upserts the member, allowlists the email and sets isTechAdmin, with an audit entry (docs/04 §6).
 * Run once against production after the first deploy. Never put admin emails in code.
 */
import { eq } from "drizzle-orm";
import { auditLog, memberEmails, members } from "../src/server/db/schema";
import { describeTarget, scriptDb } from "./lib/db";

async function main() {
  const [rawEmail, name, gradYearRaw] = process.argv.slice(2);
  const email = rawEmail?.trim().toLowerCase();
  const gradYear = Number(gradYearRaw);
  if (!email || !email.includes("@") || !name || !Number.isInteger(gradYear)) {
    console.error('Usage: pnpm admin:bootstrap <email> "<name>" <gradYear>');
    process.exit(1);
  }
  const { db, pool, url } = scriptDb();
  console.log(`Target: ${describeTarget(url)}`);
  await db.transaction(async (tx) => {
    const [existing] = await tx
      .select({ memberId: memberEmails.memberId })
      .from(memberEmails)
      .where(eq(memberEmails.email, email));
    let memberId = existing?.memberId;
    if (memberId) {
      await tx.update(members).set({ isTechAdmin: true, status: "active" }).where(eq(members.id, memberId));
    } else {
      const [m] = await tx
        .insert(members)
        .values({ name, gradYear, isTechAdmin: true })
        .returning({ id: members.id });
      memberId = m!.id;
      await tx.insert(memberEmails).values({ memberId, email, isPrimary: true });
    }
    await tx.insert(auditLog).values({
      actorMemberId: null,
      action: "techadmin.bootstrap",
      entityType: "member",
      entityId: memberId,
      after: { email, isTechAdmin: true },
    });
    console.log(`${email} is now a tech admin (member ${memberId}).`);
  });
  await pool.end();
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
