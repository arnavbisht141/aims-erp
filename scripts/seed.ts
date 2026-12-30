/**
 * pnpm db:seed — fill a NON-production database with fictional data (@example.com people).
 * Never runs against production: refuses when NODE_ENV/VERCEL_ENV is production, and asks for
 * --yes when the host isn't local. Idempotent-ish: it wipes app data first (only with --reset).
 */
import { sql } from "drizzle-orm";
import { describeTarget, scriptDb } from "./lib/db";
import { seedBase } from "./seed/base";
import { seedCommunity } from "./seed/community";
import { seedMeets } from "./seed/meets";
import { seedOpportunities } from "./seed/opportunities";
import { seedProjects } from "./seed/projects";
import { seedResources } from "./seed/resources";
import { seedWork } from "./seed/work";

async function main() {
  if (process.env.NODE_ENV === "production" || process.env.VERCEL_ENV === "production") {
    throw new Error("Refusing to seed: this looks like production.");
  }
  const { db, pool, url } = scriptDb();
  const host = new URL(url).hostname;
  const local = ["localhost", "127.0.0.1", "::1"].includes(host);
  if (!local && !process.argv.includes("--yes")) {
    throw new Error(`Target is ${describeTarget(url)}. Re-run with --yes if this is a dev/preview database.`);
  }
  if (process.argv.includes("--reset")) {
    console.log("Resetting app data…");
    await db.execute(sql`
      do $$ declare r record; begin
        for r in (select tablename from pg_tables where schemaname = 'public' and tablename not like '__drizzle%') loop
          execute 'truncate table ' || quote_ident(r.tablename) || ' cascade';
        end loop;
      end $$;`);
  }
  console.log(`Seeding ${describeTarget(url)}…`);
  const cast = await seedBase(db);
  const projects = await seedProjects(db, cast);
  const opps = await seedOpportunities(db, cast);
  await seedMeets(db, cast, projects);
  await seedResources(db, cast);
  await seedWork(db, cast);
  await seedCommunity(db, cast, { projects, opps });
  console.log("Done. Sign in locally with ENABLE_DEV_LOGIN=true and pick a persona.");
  await pool.end();
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
